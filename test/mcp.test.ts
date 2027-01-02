import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import WebSocket from 'ws';
import { createMcp, type Mcp } from '../src/mcp';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { currentMcp, mcpConfig } from '../src/server/studio';
import { appPort, listMcpRuns, projectLabel, projectPort, projectRuns, registerMcpRun, sitePort, unregisterMcpRun, type McpProject } from '../src/server/mcpPort';
import { describeMcp } from '../src/server/commands';
import { mcpServers } from '../src/server/studio';

let mcp: Mcp;
let client: Client;
let port: number;
const editors: WebSocket[] = [];

/** A fake editor tab: answers the bridge's methods with `handle`. */
function editor(handle: (method: string, params: any) => unknown, origin = 'http://localhost:5174', query = ''): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/${query}`, { origin });
    editors.push(ws);
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'hello', info: { title: 'Luna Studio' } }));
      resolve(ws);
    });
    ws.on('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    ws.on('error', reject);
    ws.on('message', async (raw) => {
      const m = JSON.parse(raw.toString());
      try {
        ws.send(JSON.stringify({ id: m.id, result: await handle(m.method, m.params) }));
      } catch (e) {
        ws.send(JSON.stringify({ id: m.id, error: (e as Error).message }));
      }
    });
  });
}

const settle = () => new Promise((r) => setTimeout(r, 30));
const textOf = (r: any) => JSON.parse(r.content[0].text);

async function start(opts: Parameters<typeof createMcp>[0] = {}) {
  mcp = createMcp({ port: 0, log: () => undefined, timeoutMs: 500, ...opts });
  port = await mcp.listening;
  const [a, b] = InMemoryTransport.createLinkedPair();
  await mcp.server.connect(a);
  client = new Client({ name: 'test', version: '1' });
  await client.connect(b);
}

beforeEach(() => start());

afterEach(async () => {
  editors.splice(0).forEach((w) => w.close());
  await client.close();
  await mcp.close();
});

describe('the MCP server', () => {
  it('lists the tools and tells Claude how to work', async () => {
    const names = (await client.listTools()).tools.map((t) => t.name);
    for (const n of ['editor_status', 'list_records', 'open_record', 'create_record', 'update_record', 'publish', 'add_html', 'screenshot', 'set_device', 'save_component', 'insert_component', 'detach_component'])
      expect(names).toContain(n);
    expect(names).not.toContain('eval');
  });

  it('knows where a site\'s files go and how a local folder gets to the dashboard', async () => {
    const tools = (await client.listTools()).tools;
    const by = (n: string) => tools.find((t) => t.name === n)!;
    expect(by('upload_file').description).toMatch(/top folder Assets, public/);
    expect(by('list_files').description).toMatch(/Assets/);
    expect(by('publish_to_dashboard').description).toMatch(/Assets/);
    expect(Object.keys((by('publish_to_dashboard').inputSchema as any).properties).sort()).toEqual(['app', 'id']);
    const said = client.getInstructions() || '';
    for (const part of ['top folder Assets, which is public', 'list_apps', 'publish_to_dashboard', 'do not upload them one by one', 'Import → From the local folder', 'shared with the user has a role']) expect(said).toContain(part);

    const calls: Array<[string, any]> = [];
    await editor((method, params) => {
      calls.push([method, params]);
      if (method === 'dashboard_apps') return { dashboard: 'https://dashboard.example.com', publishesTo: null, apps: [{ id: 'a1', name: 'Shop', shared: true, access: { files: 'edit', pages: 'publish' } }] };
      if (method === 'publish_to_dashboard') {
        if (!params.app) throw new Error('This folder has not been published to an application yet: name one (app). Applications: Shop (a1).');
        return { app: { id: 'a1', name: 'Shop' }, records: [{ kind: 'page', name: 'Home', id: 'p1', created: true, published: true }], warnings: [] };
      }
      return { ok: true };
    });
    await settle();
    expect(textOf(await client.callTool({ name: 'list_apps', arguments: {} }))).toMatchObject({ apps: [{ id: 'a1', access: { files: 'edit' } }] });
    expect(calls.at(-1)).toEqual(['dashboard_apps', {}]);
    const no: any = await client.callTool({ name: 'publish_to_dashboard', arguments: {} });
    expect(no.isError).toBe(true);
    expect(no.content[0].text).toMatch(/name one \(app\)/);
    expect(textOf(await client.callTool({ name: 'publish_to_dashboard', arguments: { id: 'p1', app: 'Shop' } }))).toMatchObject({ app: { id: 'a1' }, records: [{ published: true }] });
    expect(calls.at(-1)).toEqual(['publish_to_dashboard', { id: 'p1', app: 'Shop' }]);
  });

  it('tells one design with many contents (a template and records) from parts that repeat (components)', async () => {
    const tools = (await client.listTools()).tools;
    const ins = client.getInstructions() || '';
    expect(ins).not.toMatch(/page-slot/);
    expect(ins).toMatch(/Never copy the page for each item/);
    expect(ins).toMatch(/no layouts/);
    for (const n of ['save_template', 'set_page_template', 'bind_field', 'set_page_data', 'add_data_record', 'upload_file', 'set_languages', 'set_translation', 'check_seo']) {
      expect(tools.map((t) => t.name)).toContain(n);
      expect(ins).toContain(n);
    }
    const create: any = tools.find((t) => t.name === 'create_record')!;
    expect(Object.keys(create.inputSchema.properties)).toEqual(expect.arrayContaining(['name', 'slug', 'parentId', 'from']));
    expect(create.inputSchema.properties.kind).toBeUndefined();
    expect(create.inputSchema.properties.layoutId).toBeUndefined();
    expect(create.description).toMatch(/add_data_record/);
    for (const t of tools) expect(`${t.name}: ${t.description}`).not.toMatch(/\blayouts?\b/i);
  });

  it('keeps every setting of a template field on the way to the editor', async () => {
    const calls: any[] = [];
    await editor((m, p) => (calls.push([m, p]), { ok: true }));
    await settle();
    const fields = [{ name: 'specs', type: 'repeater', label: 'Specs', fields: [{ name: 'label', type: 'text', required: true }] }];
    await client.callTool({ name: 'save_template', arguments: { name: 'Product', fields } });
    expect(calls.at(-1)).toEqual(['save_template', { name: 'Product', fields }]);
  });

  it('says how to connect when no editor is there', async () => {
    const r = textOf(await client.callTool({ name: 'editor_status', arguments: {} }));
    expect(r.connected).toBe(false);
    expect(r.hint).toMatch(/--mcp/);
    const e: any = await client.callTool({ name: 'get_page', arguments: {} });
    expect(e.isError).toBe(true);
    expect(e.content[0].text).toMatch(/not connected/);
  });

  it('passes calls to the editor and its answers back', async () => {
    const calls: Array<[string, any]> = [];
    await editor((method, params) => {
      calls.push([method, params]);
      if (method === 'info') return { open: { id: 'p1', kind: 'page' } };
      if (method === 'add_html') return { added: ['c1'] };
      if (method === 'publish') throw new Error('Publishing needs the remote mode.');
      if (method === 'screenshot') return { imageBase64: 'AAAA', mimeType: 'image/jpeg', width: 375, height: 800 };
      return { ok: true };
    });
    await settle();

    const st = textOf(await client.callTool({ name: 'editor_status', arguments: {} }));
    expect(st).toMatchObject({ connected: true, page: { title: 'Luna Studio' }, open: { id: 'p1' } });

    const add = textOf(await client.callTool({ name: 'add_html', arguments: { html: '<section class="hero"></section>', css: '.hero{}' } }));
    expect(add).toEqual({ added: ['c1'] });
    expect(calls.at(-1)).toEqual(['add_html', { html: '<section class="hero"></section>', css: '.hero{}' }]);

    const pub: any = await client.callTool({ name: 'publish', arguments: {} });
    expect(pub.isError).toBe(true);
    expect(pub.content[0].text).toBe('Publishing needs the remote mode.');

    const shot: any = await client.callTool({ name: 'screenshot', arguments: { device: 'mobile' } });
    expect(shot.content[0]).toEqual({ type: 'image', data: 'AAAA', mimeType: 'image/jpeg' });
    expect(JSON.parse(shot.content[1].text)).toEqual({ width: 375, height: 800 });
    expect(calls.at(-1)).toEqual(['screenshot', { device: 'mobile' }]);
  });

  it('checks the arguments before the editor sees them', async () => {
    const calls: string[] = [];
    await editor((m) => void calls.push(m));
    await settle();
    const r: any = await client.callTool({ name: 'set_device', arguments: { device: 'watch' } });
    expect(r.isError).toBe(true);
    expect(calls).toEqual([]);
  });

  it('gives up on an editor that does not answer', async () => {
    await editor(() => new Promise(() => undefined));
    await settle();
    const r: any = await client.callTool({ name: 'get_tree', arguments: {} });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/did not answer "get_tree"/);
  });

  it('lets the newest tab take over', async () => {
    const first = await editor(() => ({ tab: 1 }));
    await editor(() => ({ tab: 2 }));
    await settle();
    expect(first.readyState).toBeGreaterThan(WebSocket.OPEN);
    expect(textOf(await client.callTool({ name: 'get_page', arguments: {} }))).toEqual({ tab: 2 });
  });

  it('refuses pages of other origins', async () => {
    await expect(editor(() => 1, 'https://evil.example')).rejects.toThrow(/403/);
    await expect(editor(() => 1, 'http://localhost:3000')).resolves.toBeTruthy();
  });

  it('wants the token when it has one', async () => {
    await client.close();
    await mcp.close();
    await start({ token: 's3cret' });
    await expect(editor(() => 1)).rejects.toThrow(/401/);
    await expect(editor(() => 1, undefined, '?token=s3cret')).resolves.toBeTruthy();
  });
});

describe('the studio side', () => {
  it('gives the page the server to connect to', () => {
    expect(mcpConfig(null)).toBeNull();
    expect(mcpConfig(true)).toEqual({ url: 'ws://127.0.0.1:8765', token: '' });
    expect(mcpConfig({ port: 9001, token: 't' })).toEqual({ url: 'ws://127.0.0.1:9001', token: 't' });
    expect(mcpConfig(true, '/x/a/site')).toEqual({ url: `ws://127.0.0.1:${sitePort('/x/a/site')}`, token: '' });
    expect(mcpConfig({ port: 9001 }, '/x/a/site')!.url).toBe('ws://127.0.0.1:9001');
  });

  it('gives every site folder its own port', () => {
    const a = sitePort('/home/me/shop/site');
    expect(sitePort('/home/me/shop/site/')).toBe(a);
    expect(a).toBeGreaterThanOrEqual(20000);
    expect(a).toBeLessThan(30000);
    const ports = new Set(['blog', 'shop', 'landing', 'docs', 'cafe', 'portfolio'].map((n) => sitePort(`/home/me/${n}/site`)));
    expect(ports.size).toBe(6);
  });

  it('gives every application of a dashboard its own port', () => {
    const url = 'https://dash.example.com';
    const gmv: McpProject = { kind: 'app', url, app: 'a1', name: 'GMV' };
    expect(projectPort(gmv)).toBe(appPort(url, 'a1'));
    expect(appPort(url + '/', 'a1')).toBe(appPort(url, 'a1'));
    const ports = new Set(['a1', 'a2', 'a3', 'a4', 'a5'].map((id) => appPort(url, id)));
    expect(ports.size).toBe(5);
    expect(appPort('https://other.example.com', 'a1')).not.toBe(appPort(url, 'a1'));
    expect(projectLabel(gmv)).toBe('GMV · dash.example.com');
    expect(projectLabel({ kind: 'site', site: '/x/site' })).toBe('local folder /x/site');
  });

  it('finds the servers of each project, the newest has the editor', () => {
    process.env.LUNA_STUDIO_MCP_DIR = mkdtempSync(path.join(os.tmpdir(), 'luna-mcp-'));
    try {
      const site = '/home/me/shop/site';
      const url = 'https://dash.example.com';
      const gmv: McpProject = { kind: 'app', url, app: 'a1', name: 'GMV' };
      const cv: McpProject = { kind: 'app', url, app: 'a2', name: 'CVMaker' };
      expect(currentMcp(true, site)!.url).toBe(`ws://127.0.0.1:${sitePort(site)}`);
      expect(currentMcp(true, gmv)!.url).toBe(`ws://127.0.0.1:${appPort(url, 'a1')}`);
      expect(describeMcp([])).toMatch(/no Claude chat is open/);

      const other = process.ppid; // another live process
      registerMcpRun({ port: 24000, token: '', pid: other, project: { kind: 'site', site }, started: 1 });
      registerMcpRun({ port: 24100, token: 'g', pid: process.pid, project: gmv, started: 2 });
      registerMcpRun({ port: 2 ** 15, token: '', pid: 2 ** 22 + 12345, project: cv, started: 3 }); // gone
      expect(listMcpRuns().map((r) => r.port)).toEqual([24000, 24100]);
      expect(projectRuns({ kind: 'site', site: site + '/' }).map((r) => r.port)).toEqual([24000]);
      expect(currentMcp(true, site)).toEqual({ url: 'ws://127.0.0.1:24000', token: '' });
      expect(currentMcp(true, gmv)).toEqual({ url: 'ws://127.0.0.1:24100', token: 'g' });
      expect(currentMcp(true, cv)!.url).toBe(`ws://127.0.0.1:${appPort(url, 'a2')}`);
      // A server started with the name only (the dashboard could not be asked) is still GMV's.
      expect(projectRuns({ kind: 'app', url, app: 'gmv', name: 'gmv' }).map((r) => r.port)).toEqual([24100]);
      expect(projectRuns({ kind: 'app', url: 'https://other.example.com', app: 'a1', name: 'GMV' })).toEqual([]);

      const servers = mcpServers(true, gmv);
      expect(servers.map((x) => [x.port, x.mine, x.project])).toEqual([
        [24000, false, `local folder ${site}`],
        [24100, true, 'GMV · dash.example.com'],
      ]);
      expect(mcpServers(null, gmv)).toEqual([]);
      expect(describeMcp(listMcpRuns())).toBe(`Claude chats open:\n            24000  local folder ${site}\n            24100  GMV · dash.example.com`);

      unregisterMcpRun();
      expect(listMcpRuns().map((r) => r.port)).toEqual([24000]);
      unregisterMcpRun(other);
      expect(listMcpRuns()).toEqual([]);
    } finally {
      delete process.env.LUNA_STUDIO_MCP_DIR;
    }
  });
});

describe('a taken port', () => {
  it('moves to the next free one with tryNext, fails without', async () => {
    const taken = mcp; // listens on `port`
    const other = createMcp({ port, log: () => undefined });
    await expect(other.listening).rejects.toThrow(/EADDRINUSE/);
    await other.close();
    const next = createMcp({ port, tryNext: 5, log: () => undefined });
    const p = await next.listening;
    expect(p).not.toBe(port);
    expect(p).toBeGreaterThan(0);
    await next.close();
    expect(taken).toBe(mcp);
});
});
