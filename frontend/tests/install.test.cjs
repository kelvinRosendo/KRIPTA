const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const installScript = fs.readFileSync('services/install.js', 'utf8');

function openPage({ preference = null, standalone = false, userAgent = 'Android' } = {}) {
  const windowEvents = new Map();
  const elements = Object.fromEntries(
    ['install-offer', 'install-app', 'dismiss-install', 'install-help', 'login-role'].map(id => [id, {
      hidden: true,
      addEventListener(type, callback) { this[type] = callback; },
      focus() { this.focused = true; }
    }])
  );
  const context = vm.createContext({
    document: { getElementById: id => elements[id] },
    navigator: { userAgent },
    window: {
      isSecureContext: true,
      addEventListener: (type, callback) => windowEvents.set(type, callback),
      matchMedia: () => ({ matches: standalone, addEventListener() {} })
    },
    localStorage: {
      getItem: () => preference,
      setItem: (key, value) => { preference = value; },
      removeItem: () => { preference = null; }
    }
  });
  vm.runInContext(installScript, context);
  return { elements, windowEvents, context, preference: () => preference };
}

test('first visit offers installation immediately and Chrome asks only after a click', async () => {
  const { elements, windowEvents, preference } = openPage();
  assert.equal(elements['install-offer'].hidden, false);
  let asked = false;
  let prevented = false;
  windowEvents.get('beforeinstallprompt')({
    preventDefault() { prevented = true; },
    async prompt() { asked = true; },
    userChoice: Promise.resolve({ outcome: 'accepted' })
  });
  assert.equal(prevented, true);
  assert.equal(asked, false);
  await elements['install-app'].click();
  assert.equal(asked, true);
  assert.equal(elements['install-offer'].hidden, true);
  assert.equal(preference(), 'installed');
});

test('dismissal survives reload and registration restores the offer only in the browser', async () => {
  const firstVisit = openPage();
  firstVisit.elements['dismiss-install'].click();
  assert.equal(firstVisit.elements['login-role'].focused, true);
  const afterReload = openPage({ preference: firstVisit.preference() });
  assert.equal(afterReload.elements['install-offer'].hidden, true);
  afterReload.context.offerKriptaInstallAfterRegistration();
  assert.equal(afterReload.elements['install-offer'].hidden, false);

  const installed = openPage({ preference: 'installed' });
  installed.context.offerKriptaInstallAfterRegistration();
  assert.equal(installed.elements['install-offer'].hidden, true);
  assert.equal(openPage({ standalone: true }).elements['install-offer'].hidden, true);
});

test('iPhone shows manual installation before a native prompt is available', async () => {
  const { elements } = openPage({ userAgent: 'iPhone' });
  await elements['install-app'].click();
  assert.equal(elements['install-help'].hidden, false);
  assert.match(elements['install-help'].textContent, /Safari.*Adicionar à Tela de Início/);
});
