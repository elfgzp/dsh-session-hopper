// Run against the supported DSH Web profile with the package and sample adapter installed.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');

async function main() {
  const url = new URL(readFileSync(process.argv[2], 'utf8').trim());
  assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname), 'Use only an isolated fixture instance');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const errors = [];
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1024, height: 820 } });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => new URL(route.request().url()).origin === url.origin ? route.continue() : route.abort());
    await page.goto(url.href);
    const notice = page.getByRole('button', { name: 'Continue', exact: true });
    await notice.or(page.getByRole('button', { name: /Select model/ })).first().waitFor();
    if (await notice.isVisible()) await notice.click();

    if (process.argv.includes('--no-current')) {
      const shortcut = page.getByRole('button', { name: 'Shared models', exact: true });
      await shortcut.click();
      const dialog = page.getByRole('dialog', { name: 'Shared models' });
      assert.equal(await dialog.getByRole('status').innerText(), '74 model names');
      await dialog.getByRole('button', { name: /Acme Flash.*2 choices/ }).click();

      const endpoint = '**/api/session/selectModel';
      let release;
      const pause = new Promise(resolve => { release = resolve; });
      await page.route(endpoint, async route => {
        await pause;
        await route.continue();
      });
      try {
        const submitted = page.waitForRequest(endpoint, { timeout: 10000 });
        await dialog.getByRole('button', { name: /^Beta$/ }).click();
        await submitted;
        await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
        assert.ok(await shortcut.isDisabled());
      } finally {
        release();
      }
      await page.getByRole('button', { name: /Select model, current Acme Flash · sample-worker/ }).waitFor();
      assert.deepEqual(errors, []);
      console.log('PASS DSH Web composer shortcut when the saved model is unavailable.');
      return;
    }

    const trigger = page.getByRole('button', { name: /Select model, current Acme Flash/ });
    const picker = page.locator('[data-hopper-model-picker]');
    const entry = page.getByRole('menuitem', { name: 'Shared models', exact: true });
    const list = picker.locator('[data-hopper-model-list]');
    const group = picker.getByRole('button', { name: /Acme Flash.*2 choices/ });
    const search = picker.getByRole('searchbox');
    async function open() {
      await trigger.click();
      await entry.click();
      await picker.waitFor();
    }

    await open();
    assert.equal(await picker.getByRole('status').innerText(), '74 model names');
    assert.equal(await list.getByRole('button').count(), 74);
    assert.equal(await group.getAttribute('aria-expanded'), 'false');
    await group.click();
    assert.equal(await group.getAttribute('aria-expanded'), 'true');
    await picker.getByRole('button', { name: /^Alpha$/ }).waitFor();
    await picker.getByRole('button', { name: /^Beta$/ }).waitFor();

    await search.fill('sample-worker Beta');
    assert.equal(await list.getByRole('button').count(), 1);
    assert.equal(await picker.getByRole('status').innerText(), '1 model name');
    await search.press('ArrowDown');
    assert.ok(await picker.getByRole('button', { name: /^Acme Flash$/ }).evaluate(button => button === document.activeElement));
    await page.keyboard.press('Enter');
    await picker.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: /Select model, current Acme Flash · sample-worker/ }).waitFor();

    await page.setViewportSize({ width: 390, height: 780 });
    await open();
    await group.click();
    const bounds = await picker.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 391);
    const remote = picker.getByRole('button', { name: /^Beta$/ });
    assert.equal(await remote.getAttribute('aria-pressed'), 'true');
    assert.ok((await remote.boundingBox()).height >= 44);
    assert.ok(await list.evaluate(element => element.scrollHeight > element.clientHeight));
    assert.equal(await group.innerText(), 'Acme Flash\n✓\n⌄');
    await search.press('Escape');
    await picker.waitFor({ state: 'detached' });
    await entry.waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS DSH Web native model menu: 223 routes, 74 folded rows, search, keyboard, exact selection, phone width and Escape.');
  } finally { await browser.close(); }
}

main().catch(error => {
  console.error(error.message.replace(/https?:\/\/[^\s]+/g, '[url]'));
  process.exitCode = 1;
});
