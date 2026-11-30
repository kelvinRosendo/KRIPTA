/* ── Camada central de comunicação com o backend (Sprint 1) ──
   Todas as chamadas HTTP passam por aqui.
   - envia/recebe JSON
   - injeta JWT no header Authorization
   - interpreta erros padrão do Spring Boot (Sprint 10)
   - detecta 401 (Sessão expirada, Sprint 18)
   - trata erros de rede/timeout (Sprint 19)
   - com DEV_MODE ligado, cai em dados de demonstração (ver config.js);
     com DEV_MODE desligado, nenhum mock: os erros reais propagam
*/

function normalizeError(status, payload) {
  var err = new Error((payload && payload.message) || 'Erro inesperado');
  err.status = status;
  err.code = (payload && payload.error) || 'ERROR';
  err.fields = (payload && (payload.errors || payload.fields)) || null;
  return err;
}

/* Interruptor global. Fora dele, devFallback é inerte por completo. */
function devMockEnabled() {
  return Boolean(DEV_MODE);
}

/* Piso de latência do mock: segura a resposta o suficiente para o navegador
   pintar o skeleton entre o showLoading() e a renderização do conteúdo.
   Só roda quando existe mock de resposta; rota sem mock não ganha atraso. */
function devDelay() {
  var ms = Number(DEV_LATENCY) || 0;
  if (ms <= 0) return Promise.resolve();
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

async function devFallback(method, path, body) {
  if (path.indexOf('/auth/') === 0 || path.indexOf('/ai/') === 0 || path === '/users/me') return undefined;
  if (!devMockEnabled()) return undefined;
  if (typeof devMock !== 'function') return undefined;
  var value;
  try {
    value = devMock(method, path, body);
  } catch (e) {
    console.warn('Mock de dev falhou para', path, e);
    return undefined;
  }
  if (value === undefined) return undefined;
  await devDelay();
  return value;
}

async function apiRequest(method, path, body, timeoutMs) {
  var headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (State.token && path !== '/health') {
    headers['Authorization'] = 'Bearer ' + State.token;
  }

  var controller = timeoutMs ? new AbortController() : null;
  var timeout = controller && setTimeout(function () { controller.abort(); }, timeoutMs);
  var res;
  var responseText;
  try {
    res = await fetch(API_URL + path, {
      method: method,
      headers: headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller ? controller.signal : undefined,
    });
    responseText = await res.text();
  } catch (e) {
    if (controller && controller.signal.aborted) {
      var timeoutError = new Error('O servidor demorou para responder. Aguarde alguns segundos e tente novamente.');
      timeoutError.status = 0;
      timeoutError.code = 'TIMEOUT';
      throw timeoutError;
    }
    var mock = await devFallback(method, path, body);
    if (mock !== undefined) return mock;
    var netErr = new Error('Não foi possível conectar ao servidor. Verifique sua conexão.');
    netErr.status = 0;
    netErr.code = 'NETWORK_ERROR';
    throw netErr;
  } finally {
    if (controller) clearTimeout(timeout);
  }

  var payload = null;
  if (responseText) {
    try {
      payload = JSON.parse(responseText);
    } catch (e) {
      payload = null;
    }
  }

  if (res.status === 401) {
    var isAuthEndpoint = path.indexOf('/auth/login') !== -1 || path.indexOf('/auth/register') !== -1;
    /* Sem mock, o 401 é a resposta real do servidor: encerra a sessão. */
    if (!isAuthEndpoint) {
      handleSessionExpired();
    }
    var mock401 = await devFallback(method, path, body);
    if (mock401 !== undefined) return mock401;
    throw normalizeError(401, payload);
  }

  if (!res.ok) {
    var mockErr = await devFallback(method, path, body);
    if (mockErr !== undefined) return mockErr;
    throw normalizeError(res.status, payload);
  }

  return payload;
}

var api = {
  get: function (path, timeoutMs) {
    return apiRequest('GET', path, undefined, timeoutMs);
  },
  post: function (path, body, timeoutMs) {
    return apiRequest('POST', path, body, timeoutMs);
  },
  put: function (path, body) {
    return apiRequest('PUT', path, body);
  },
  patch: function (path, body) {
    return apiRequest('PATCH', path, body);
  },
  del: function (path) {
    return apiRequest('DELETE', path);
  },
  request: apiRequest,
};
