/* Looks into the running Windows app and checks the page it shows. */
const { chromium } = require(process.argv[2]);
(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const page = browser.contexts()[0].pages()[0];
  await page.waitForSelector('#loginIdentifier', { timeout: 60000 });
  const seen = await page.evaluate(() => ({
    address: location.href,
    inApp: document.documentElement.classList.contains('in-app'),
    wide: document.documentElement.scrollWidth <= innerWidth,
  }));
  console.log(JSON.stringify(seen));
  const good = seen.address === 'https://bhrmv13.github.io/students-/index.html' && seen.inApp && seen.wide;
  if (!good) console.log('::error::' + JSON.stringify(seen));
  process.exit(good ? 0 : 1);
})().catch((e) => { console.log('::error::' + e.message.split('\n')[0]); process.exit(1); });
