const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
test('401 clears session, validation fields survive and auth never falls back to mock', async () => {
  let expired = 0;
  const context = {API_URL:'http://localhost:8080/api', State:{token:'expired'}, DEV_MODE:true, DEV_LATENCY:0,
    handleSessionExpired:()=>{expired++; context.State.token=null;},
    devMock:()=>({token:'fake'}),
    fetch:async()=>({status:401,ok:false,text:async()=>'{"message":"Sessão inválida"}'})};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('services/api.js','utf8'),context);
  await assert.rejects(context.api.get('/users/me'), {status:401});
  assert.equal(expired,1);
  assert.equal(context.State.token,null);
  await assert.rejects(context.api.post('/auth/login',{}), {status:401});
  assert.equal(expired,1);
  context.fetch = async()=>{throw new Error('offline');};
  await assert.rejects(context.api.post('/auth/register',{}), {code:'NETWORK_ERROR'});
  assert.equal(context.normalizeError(400,{errors:{rm:'Obrigatório'}}).fields.rm,'Obrigatório');
});

test('startup health check is public and login can time out while reading the response', async () => {
  const context = vm.createContext({
    API_URL: 'https://api.example/api', State: { token: 'jwt' }, DEV_MODE: false,
    AbortController, setTimeout, clearTimeout,
    fetch: async (url, { headers, signal }) => {
      if (url.endsWith('/health')) {
        assert.equal(Object.keys(headers).length, 0);
        return { ok: true, text: async () => '{"status":"UP"}' };
      }
      return {
        ok: true,
        text: () => new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        })
      };
    }
  });
  vm.runInContext(fs.readFileSync('services/api.js', 'utf8'), context);
  assert.equal((await context.api.get('/health', 100)).status, 'UP');
  await assert.rejects(context.api.post('/auth/login', {}, 10), { code: 'TIMEOUT' });
});
