// Lee y guarda archivos JSON del repositorio privado de datos con la API de GitHub.
// Cada guardado es un commit: el historial de GitHub queda como registro de quién hizo qué y cuándo.

const API = 'https://api.github.com';

export class ErrorGitHub extends Error {
  constructor(mensaje, status) {
    super(mensaje);
    this.status = status;
  }
}

function aBase64(texto) {
  const bytes = new TextEncoder().encode(texto);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function deBase64(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export class RepoDatos {
  constructor({ token, propietario, repo, fetchFn = globalThis.fetch.bind(globalThis) }) {
    this.token = token;
    this.base = `${API}/repos/${encodeURIComponent(propietario)}/${encodeURIComponent(repo)}/contents/`;
    this.fetch = fetchFn;
  }

  async _pedir(ruta, opciones = {}) {
    const r = await this.fetch(this.base + ruta, {
      ...opciones,
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + this.token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opciones.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (r.ok) return r.json();
    let detalle = '';
    try {
      detalle = (await r.json()).message || '';
    } catch {
      /* sin cuerpo */
    }
    const textos = {
      401: 'La clave de acceso no es válida o ha caducado',
      403: 'La clave de acceso no tiene permiso para este repositorio',
      404: 'No se encuentra el archivo o el repositorio (o la clave no tiene acceso)',
    };
    throw new ErrorGitHub(textos[r.status] || `GitHub respondió ${r.status} ${detalle}`, r.status);
  }

  // Devuelve { valor, sha }. Si el archivo no existe y se da un valor por defecto, lo devuelve con sha null.
  async leer(ruta, porDefecto) {
    try {
      const j = await this._pedir(ruta);
      return { valor: JSON.parse(deBase64(j.content)), sha: j.sha };
    } catch (e) {
      if (e.status === 404 && porDefecto !== undefined) return { valor: porDefecto, sha: null };
      throw e;
    }
  }

  async escribir(ruta, valor, sha, mensaje) {
    const cuerpo = { message: mensaje, content: aBase64(JSON.stringify(valor, null, 2) + '\n') };
    if (sha) cuerpo.sha = sha;
    const j = await this._pedir(ruta, { method: 'PUT', body: JSON.stringify(cuerpo) });
    return j.content.sha;
  }

  // Lee, aplica el cambio y guarda. Si otra persona guardó entre medias (409/422),
  // vuelve a leer y aplica el cambio sobre lo nuevo: nunca se pisa el trabajo de otro.
  // cambiar(valor) devuelve { valor, mensaje, resultado }.
  async actualizar(ruta, porDefecto, cambiar, intentos = 4) {
    for (let i = 1; ; i++) {
      const { valor, sha } = await this.leer(ruta, porDefecto);
      const r = cambiar(valor);
      try {
        const nuevoSha = await this.escribir(ruta, r.valor, sha, r.mensaje);
        return { valor: r.valor, sha: nuevoSha, resultado: r.resultado };
      } catch (e) {
        if ((e.status === 409 || e.status === 422) && i < intentos) continue;
        throw e;
      }
    }
  }
}
