import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RepoDatos } from '../js/github.js';

// GitHub de mentira en memoria: guarda contenido y sha, y rechaza con 409 si el sha no coincide.
function githubFalso() {
  const archivos = new Map();
  let n = 0;
  const llamadas = [];
  const fetchFn = async (url, op = {}) => {
    const ruta = decodeURIComponent(url.split('/contents/')[1]);
    llamadas.push({ metodo: op.method || 'GET', ruta, auth: op.headers.Authorization });
    const resp = (status, cuerpo) => ({ ok: status < 300, status, json: async () => cuerpo });
    if (!op.method) {
      const f = archivos.get(ruta);
      return f ? resp(200, { content: f.content, sha: f.sha }) : resp(404, { message: 'Not Found' });
    }
    const body = JSON.parse(op.body);
    const actual = archivos.get(ruta);
    if ((actual && body.sha !== actual.sha) || (!actual && body.sha)) return resp(409, { message: 'conflict' });
    const sha = 'sha' + ++n;
    archivos.set(ruta, { content: body.content, sha, message: body.message });
    return resp(201, { content: { sha } });
  };
  return { archivos, llamadas, fetchFn };
}

test('escribe y lee JSON con acentos y emojis', async () => {
  const gh = githubFalso();
  const repo = new RepoDatos({ token: 't0k', propietario: 'yo', repo: 'datos', fetchFn: gh.fetchFn });
  const sha = await repo.escribir('avisos.json', { texto: 'Avería en el ascensor 👍' }, null, 'prueba');
  const { valor, sha: leido } = await repo.leer('avisos.json');
  assert.equal(valor.texto, 'Avería en el ascensor 👍');
  assert.equal(leido, sha);
  assert.equal(gh.llamadas[0].auth, 'Bearer t0k');
});

test('si el archivo no existe devuelve el valor por defecto', async () => {
  const gh = githubFalso();
  const repo = new RepoDatos({ token: 't', propietario: 'yo', repo: 'datos', fetchFn: gh.fetchFn });
  assert.deepEqual(await repo.leer('nada.json', []), { valor: [], sha: null });
  await assert.rejects(repo.leer('nada.json'), /No se encuentra/);
});

test('si otro guarda a la vez, reintenta sobre lo nuevo y no pierde ningún cambio', async () => {
  const gh = githubFalso();
  const repo = new RepoDatos({ token: 't', propietario: 'yo', repo: 'datos', fetchFn: gh.fetchFn });
  await repo.escribir('n.json', { lista: [] }, null, 'inicio');
  let primera = true;
  const r = await repo.actualizar('n.json', null, (v) => {
    if (primera) {
      primera = false;
      // Simula que otra persona guarda justo después de nuestra lectura.
      const otro = gh.archivos.get('n.json');
      const json = JSON.stringify({ lista: ['de otro'] });
      gh.archivos.set('n.json', { content: Buffer.from(json).toString('base64'), sha: 'shaOtro' });
      void otro;
    }
    return { valor: { lista: [...v.lista, 'mío'] }, mensaje: 'añadir' };
  });
  assert.deepEqual(r.valor.lista, ['de otro', 'mío']);
});
