var offerKriptaInstallAfterRegistration = (function () {
  var offer = document.getElementById('install-offer');
  var install = document.getElementById('install-app');
  var dismiss = document.getElementById('dismiss-install');
  var help = document.getElementById('install-help');
  var standalone = window.matchMedia('(display-mode: standalone)');
  var storageKey = 'kripta_install_offer';
  var preference;
  var deferredPrompt;

  try {
    preference = localStorage.getItem(storageKey);
  } catch (error) { /* O navegador pode bloquear o armazenamento. */ }

  function render() {
    offer.hidden = !window.isSecureContext || standalone.matches || navigator.standalone === true ||
      preference === 'dismissed' || preference === 'installed';
  }

  function savePreference(value) {
    preference = value;
    try {
      if (value) localStorage.setItem(storageKey, value);
      else localStorage.removeItem(storageKey);
    } catch (error) { /* A preferência continua valendo nesta página. */ }
    render();
  }

  function showManualHelp() {
    var ua = navigator.userAgent;
    var onIOS = /iPhone|iPad|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (onIOS) {
      help.textContent = 'No Safari, toque em Compartilhar → Adicionar à Tela de Início. Ative “Abrir como App da Web” se essa opção aparecer.';
    } else if (/Android/.test(ua)) {
      help.textContent = 'No Chrome, abra o menu ⋮ → Adicionar à tela inicial → Instalar.';
    } else {
      help.textContent = 'Procure “Instalar” no menu ou na barra de endereço do Chrome ou Edge. No Safari do Mac, use Arquivo → Adicionar ao Dock.';
    }
    help.hidden = false;
  }

  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    deferredPrompt = event;
    help.hidden = true;
    if (preference === 'installed') savePreference(null);
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    savePreference('installed');
  });

  standalone.addEventListener('change', render);
  dismiss.addEventListener('click', function () {
    help.hidden = true;
    savePreference('dismissed');
    document.getElementById('login-role').focus();
  });

  install.addEventListener('click', async function () {
    if (!deferredPrompt) {
      showManualHelp();
      return;
    }

    var prompt = deferredPrompt;
    deferredPrompt = null;
    install.disabled = true;
    try {
      await prompt.prompt();
      var choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') savePreference('installed');
    } catch (error) {
      showManualHelp();
    } finally {
      install.disabled = false;
    }
  });

  render();
  return function () {
    if (preference === 'dismissed') savePreference(null);
  };
})();
