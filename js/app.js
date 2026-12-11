import { RepoDatos } from './github.js';
import {
  NOMBRE_ESTADO,
  TRANSICIONES,
  datosVacios,
  crearAviso,
  cambiarEstado,
  registrarRespuesta,
  comentar,
  registrarRecordatorio,
  pendientesDeRecordatorio,
  enlaceWhatsApp,
  textoAviso,
  textoRecordatorio,
  anadirProveedor,
  mensajeCommit,
} from './logica.js';

const RUTAS = {
  avisos: 'avisos.json',
  companeros: 'config/companeros.json',
  comunidades: 'config/comunidades.json',
  proveedores: 'config/proveedores.json',
};

const $ = (id) => document.getElementById(id);

const estado = {
  repo: null,
  conexion: null,
  datos: datosVacios(),
  companeros: [],
  comunidades: [],
  proveedores: [],
  tipo: 'incidencia',
  seleccionado: null,
};

// ---------- almacenamiento local (solo la conexión y quién eres) ----------
function leerLocal(clave) {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function guardarLocal(clave, valor) {
  try {
    if (valor === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, valor);
  } catch {
    /* modo privado: no se recuerda */
  }
}

// ---------- utilidades de pantalla ----------
function el(tag, props = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) n.append(h);
  return n;
}

function fecha(iso) {
  return new Date(iso).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function badge(e) {
  return el('span', { class: 'badge ' + e }, NOMBRE_ESTADO[e] || e);
}

function opciones(select, lista, { vacio, valor = (x) => x, texto = (x) => x } = {}) {
  const previo = select.value;
  select.replaceChildren(...(vacio ? [el('option', { value: '' }, vacio)] : []), ...lista.map((x) => el('option', { value: valor(x) }, texto(x))));
  if ([...select.options].some((o) => o.value === previo)) select.value = previo;
}

function quien() {
  return $('selQuien').value;
}

function mostrarError(e) {
  const p = $('errorGeneral');
  p.textContent = e ? e.message || String(e) : '';
  p.hidden = !e;
  if (e) window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Abre WhatsApp. La ventana se abre antes de guardar (en el mismo toque) para que el móvil no la bloquee.
function prepararVentana() {
  try {
    return window.open('', '_blank');
  } catch {
    return null;
  }
}
function abrirWhatsApp(ventana, enlace) {
  if (ventana && !ventana.closed) ventana.location.href = enlace;
  else location.href = enlace;
}

async function conBoton(boton, tarea) {
  boton.disabled = true;
  mostrarError(null);
  try {
    return await tarea();
  } catch (e) {
    mostrarError(e);
    throw e;
  } finally {
    boton.disabled = false;
  }
}

// ---------- carga ----------
async function cargar() {
  const [avisos, companeros, comunidades, proveedores] = await Promise.all([
    estado.repo.leer(RUTAS.avisos, datosVacios()),
    estado.repo.leer(RUTAS.companeros, []),
    estado.repo.leer(RUTAS.comunidades, []),
    estado.repo.leer(RUTAS.proveedores, []),
  ]);
  estado.datos = avisos.valor;
  estado.companeros = companeros.valor;
  estado.comunidades = comunidades.valor;
  estado.proveedores = proveedores.valor;
  pintarTodo();
}

// Guarda un cambio en avisos.json. operacion(datos) devuelve { datos, resultado }.
async function guardarAvisos(operacion, accion, codigo) {
  const r = await estado.repo.actualizar(RUTAS.avisos, datosVacios(), (actual) => {
    const res = operacion(actual);
    const cod = codigo || res.resultado?.codigo;
    return { valor: res.datos, mensaje: mensajeCommit(accion, cod, quien()), resultado: res.resultado };
  });
  estado.datos = r.valor;
  pintarTodo();
  return r.resultado;
}

// ---------- pintar ----------
function pintarTodo() {
  const sel = $('selQuien');
  opciones(sel, estado.companeros.map((c) => c.nombre), { vacio: '¿Quién eres?' });
  const guardado = leerLocal('quien');
  if (guardado && !sel.value && [...sel.options].some((o) => o.value === guardado)) sel.value = guardado;

  const f = $('formEnvio');
  opciones(f.proveedor, estado.proveedores, {
    vacio: estado.proveedores.length ? 'Elige proveedor' : 'Primero da de alta proveedores',
    valor: (p) => p.telefono,
    texto: (p) => p.nombre + (p.oficio ? ' · ' + p.oficio : ''),
  });
  opciones(f.companero, estado.companeros, { vacio: 'Elige compañero', valor: (c) => c.telefono, texto: (c) => c.nombre });
  opciones(f.comunidad, estado.comunidades, { vacio: 'Elige comunidad' });

  pintarRecordatorios();
  pintarLista();
  pintarDetalle();
  pintarProveedores();
}

function pintarRecordatorios() {
  const pendientes = pendientesDeRecordatorio(estado.datos);
  $('recordatorios').hidden = pendientes.length === 0;
  $('listaRecordatorios').replaceChildren(
    ...pendientes.map((a) =>
      el(
        'div',
        { class: 'row', style: 'justify-content: space-between;' },
        el('span', {}, el('strong', {}, a.codigo), ' · ', a.destinatario.nombre, ' · ', el('span', { class: 'muted' }, a.comunidad || 'encargo')),
        el('button', { onclick: (ev) => recordar(ev.currentTarget, a.codigo) }, 'Recordar'),
      ),
    ),
  );
}

function pintarLista() {
  const filtro = $('filtroEstado').value;
  const q = $('buscar').value.trim().toLowerCase();
  const lista = [...estado.datos.avisos]
    .reverse()
    .filter((a) => (filtro === 'abiertos' ? a.estado !== 'cerrado' && a.estado !== 'resuelto' : !filtro || a.estado === filtro))
    .filter((a) => !q || [a.codigo, a.comunidad, a.destinatario.nombre, a.texto].join(' ').toLowerCase().includes(q));
  $('listaAvisos').replaceChildren(
    ...(lista.length
      ? lista.map((a) =>
          el(
            'button',
            { class: 'item' + (a.codigo === estado.seleccionado ? ' sel' : ''), onclick: () => seleccionar(a.codigo) },
            el('div', { class: 'linea1' }, el('span', {}, a.codigo + ' · ' + a.destinatario.nombre), badge(a.estado)),
            el('div', { class: 'linea2' }, (a.tipo === 'encargo' ? 'Encargo · ' : a.comunidad + ' · ') + a.texto),
            el('div', { class: 'muted' }, fecha(a.creadoEn) + ' · ' + a.creadoPor),
          ),
        )
      : [el('p', { class: 'muted' }, 'No hay avisos con este filtro.')]),
  );
}

function seleccionar(codigo) {
  estado.seleccionado = codigo;
  pintarLista();
  pintarDetalle();
  $('detalle').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function pintarDetalle() {
  const caja = $('detalle');
  const a = estado.datos.avisos.find((x) => x.codigo === estado.seleccionado);
  caja.hidden = !a;
  if (!a) return;

  const formRespuesta = el(
    'form',
    {
      onsubmit: async (ev) => {
        ev.preventDefault();
        const texto = ev.target.respuesta.value;
        const r = await conBoton(ev.submitter, () =>
          guardarAvisos((d) => {
            const res = registrarRespuesta(d, a.codigo, texto, { quien: quien() });
            return { datos: res.datos, resultado: res.cambio };
          }, 'respuesta recibida', a.codigo),
        );
        if (r) alert('Respuesta guardada. El aviso pasa a «' + NOMBRE_ESTADO[r] + '».');
      },
    },
    el('label', {}, `Respuesta de ${a.destinatario.nombre} (pégala tal cual)`, el('textarea', { name: 'respuesta', style: 'min-height: 70px;', placeholder: 'Ok, voy mañana' })),
    el('button', {}, 'Guardar respuesta'),
  );

  const botonesEstado = TRANSICIONES[a.estado].map((h) =>
    el(
      'button',
      {
        class: 'sec',
        onclick: async (ev) => {
          const nota = h === 'cerrado' ? prompt('Motivo del cierre (opcional):', '') : '';
          if (nota === null) return;
          await conBoton(ev.currentTarget, () =>
            guardarAvisos((d) => ({ datos: cambiarEstado(d, a.codigo, h, { quien: quien(), nota }) }), 'pasa a ' + NOMBRE_ESTADO[h], a.codigo),
          );
        },
      },
      'Marcar ' + NOMBRE_ESTADO[h].toLowerCase(),
    ),
  );

  const formNota = el(
    'form',
    {
      onsubmit: async (ev) => {
        ev.preventDefault();
        const texto = ev.target.nota.value;
        await conBoton(ev.submitter, () => guardarAvisos((d) => ({ datos: comentar(d, a.codigo, texto, { quien: quien() }) }), 'nota', a.codigo));
      },
    },
    el('label', {}, 'Nota interna', el('input', { name: 'nota', placeholder: 'Llamé por teléfono…' })),
    el('button', { class: 'sec' }, 'Añadir nota'),
  );

  const abierto = a.estado !== 'cerrado';
  caja.replaceChildren(
    el('div', { class: 'row', style: 'justify-content: space-between;' }, el('h2', { style: 'margin:0' }, a.codigo), badge(a.estado)),
    el(
      'p',
      { class: 'muted' },
      (a.tipo === 'encargo' ? 'Encargo a ' : 'Proveedor: ') + a.destinatario.nombre + ' (+' + a.destinatario.telefono + ')',
      a.comunidad ? el('br') : null,
      a.comunidad ? 'Comunidad: ' + a.comunidad : null,
      el('br'),
      'Creado por ' + a.creadoPor + ' el ' + fecha(a.creadoEn),
    ),
    el('div', { class: 'texto-aviso' }, a.texto),
    el('p', {}, el('a', { class: 'boton sec', href: enlaceWhatsApp(a.destinatario.telefono, textoAviso(a)), target: '_blank', rel: 'noopener' }, 'Abrir WhatsApp con el aviso')),
    abierto ? formRespuesta : null,
    abierto && botonesEstado.length ? el('div', { class: 'row', style: 'margin: 12px 0;' }, botonesEstado) : null,
    formNota,
    el('h2', { style: 'margin-top: 16px;' }, 'Historial'),
    el(
      'ul',
      { class: 'tl' },
      [...a.eventos].reverse().map((e) =>
        el(
          'li',
          { class: e.tipo },
          el('div', { class: 'muted' }, fecha(e.fecha) + ' · ' + e.quien),
          el('div', {}, describirEvento(e)),
          e.nota && e.tipo !== 'enviado' && e.tipo !== 'recordatorio' ? el('div', { class: 'nota' }, e.nota) : null,
        ),
      ),
    ),
  );
}

function describirEvento(e) {
  switch (e.tipo) {
    case 'enviado':
      return e.nota;
    case 'respuesta':
      return 'Respuesta de ' + e.de + ':';
    case 'estado':
      return `${NOMBRE_ESTADO[e.de]} → ${NOMBRE_ESTADO[e.a]}`;
    case 'recordatorio':
      return 'Recordatorio enviado';
    case 'nota':
      return 'Nota:';
    default:
      return e.tipo;
  }
}

function pintarProveedores() {
  $('tablaProveedores').replaceChildren(
    ...(estado.proveedores.length
      ? estado.proveedores.map((p) =>
          el('tr', {}, el('td', {}, p.nombre), el('td', {}, p.oficio || ''), el('td', {}, el('a', { href: 'https://wa.me/' + p.telefono, target: '_blank', rel: 'noopener' }, '+' + p.telefono))),
        )
      : [el('tr', {}, el('td', { colspan: '3', class: 'muted' }, 'Todavía no hay proveedores.'))]),
  );
}

// ---------- acciones ----------
async function enviar(ev) {
  ev.preventDefault();
  const f = ev.target;
  const res = $('resultadoEnvio');
  res.replaceChildren();
  const lista = estado.tipo === 'encargo' ? estado.companeros : estado.proveedores;
  const destinatario = lista.find((x) => x.telefono === (estado.tipo === 'encargo' ? f.companero.value : f.proveedor.value));
  const ventana = prepararVentana();
  try {
    const aviso = await conBoton(ev.submitter, () =>
      guardarAvisos((d) => {
        const r = crearAviso(d, {
          tipo: estado.tipo,
          destinatario,
          comunidad: estado.tipo === 'encargo' ? '' : f.comunidad.value,
          texto: f.texto.value,
          quien: quien(),
        });
        return { datos: r.datos, resultado: r.aviso };
      }, estado.tipo === 'encargo' ? 'encargo a ' + (destinatario?.nombre || '') : 'aviso a ' + (destinatario?.nombre || '')),
    );
    const enlace = enlaceWhatsApp(aviso.destinatario.telefono, textoAviso(aviso));
    f.texto.value = '';
    res.replaceChildren(
      el('p', { class: 'exito' }, `${aviso.codigo} guardado. `, el('a', { href: enlace, target: '_blank', rel: 'noopener' }, 'Abrir WhatsApp otra vez')),
    );
    abrirWhatsApp(ventana, enlace);
  } catch {
    if (ventana) ventana.close();
  }
}

async function recordar(boton, codigo) {
  const ventana = prepararVentana();
  try {
    await conBoton(boton, () => guardarAvisos((d) => ({ datos: registrarRecordatorio(d, codigo, { quien: quien() }) }), 'recordatorio', codigo));
    const a = estado.datos.avisos.find((x) => x.codigo === codigo);
    abrirWhatsApp(ventana, enlaceWhatsApp(a.destinatario.telefono, textoRecordatorio(a)));
  } catch {
    if (ventana) ventana.close();
  }
}

async function altaProveedor(ev) {
  ev.preventDefault();
  const f = ev.target;
  const datos = { nombre: f.nombre.value, telefono: f.telefono.value, oficio: f.oficio.value };
  const r = await conBoton(ev.submitter, () =>
    estado.repo.actualizar(RUTAS.proveedores, [], (lista) => ({
      valor: anadirProveedor(lista, datos),
      mensaje: mensajeCommit('alta de proveedor ' + datos.nombre.trim(), null, quien() || 'sin indicar'),
    })),
  ).catch(() => null);
  if (!r) return;
  estado.proveedores = r.valor;
  f.reset();
  $('resultadoProveedor').className = 'exito';
  $('resultadoProveedor').textContent = 'Proveedor guardado.';
  pintarTodo();
}

// ---------- conexión ----------
function leerConexion() {
  try {
    return JSON.parse(leerLocal('conexion') || 'null');
  } catch {
    return null;
  }
}

async function conectar(conexion) {
  estado.conexion = conexion;
  estado.repo = new RepoDatos(conexion);
  await cargar();
  $('vistaConexion').hidden = true;
  $('tabs').hidden = false;
  mostrarVista('vistaAvisos');
  $('infoConexion').textContent = `Conectado a ${conexion.propietario}/${conexion.repo}.`;
  $('enlaceHistorial').href = `https://github.com/${encodeURIComponent(conexion.propietario)}/${encodeURIComponent(conexion.repo)}/commits`;
}

function pedirConexion(error) {
  $('tabs').hidden = true;
  for (const s of document.querySelectorAll('main > section')) s.hidden = true;
  $('vistaConexion').hidden = false;
  const f = $('formConexion');
  const previa = leerConexion() || {};
  f.propietario.value = previa.propietario || 'marcialql';
  f.repo.value = previa.repo || 'avisos-datos';
  const p = $('errorConexion');
  p.hidden = !error;
  p.textContent = error ? error.message : '';
}

function mostrarVista(id) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.vista === id);
}

function iniciar() {
  $('formConexion').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.target;
    const conexion = { propietario: f.propietario.value.trim(), repo: f.repo.value.trim(), token: f.token.value.trim() };
    try {
      ev.submitter.disabled = true;
      await conectar(conexion);
      guardarLocal('conexion', JSON.stringify(conexion));
      f.token.value = '';
      await pedirAlmacenamientoPersistente();
      if (!claveRecordada()) {
        mostrarError(
          new Error(
            'Este navegador no deja guardar la clave y la volverá a pedir. Abre la página en Safari o Chrome (no dentro de WhatsApp ni en modo privado) y añádela a la pantalla de inicio.',
          ),
        );
      }
    } catch (e) {
      pedirConexion(e);
    } finally {
      ev.submitter.disabled = false;
    }
  });
  $('formEnvio').addEventListener('submit', enviar);
  $('formProveedor').addEventListener('submit', altaProveedor);
  $('filtroEstado').addEventListener('change', pintarLista);
  $('buscar').addEventListener('input', pintarLista);
  $('selQuien').addEventListener('change', (e) => guardarLocal('quien', e.target.value));
  $('btnRecargar').addEventListener('click', (e) => conBoton(e.currentTarget, cargar).catch(() => {}));
  $('btnDesconectar').addEventListener('click', () => {
    if (!confirm('¿Olvidar la clave de acceso en este dispositivo?')) return;
    guardarLocal('conexion', null);
    location.reload();
  });
  for (const b of document.querySelectorAll('#tabs button')) b.addEventListener('click', () => mostrarVista(b.dataset.vista));
  for (const b of document.querySelectorAll('#segTipo button')) {
    b.addEventListener('click', () => {
      estado.tipo = b.dataset.tipo;
      for (const x of document.querySelectorAll('#segTipo button')) x.classList.toggle('on', x === b);
      const encargo = estado.tipo === 'encargo';
      $('lblProveedor').hidden = encargo;
      $('lblCompanero').hidden = !encargo;
      $('lblComunidad').hidden = encargo;
    });
  }

  $('btnReintentar').addEventListener('click', () => location.reload());

  const conexion = leerConexion();
  const fin = () => ($('cargando').hidden = true);
  if (!conexion) {
    fin();
    pedirConexion();
    return;
  }
  // Solo se vuelve a pedir la clave si GitHub la rechaza. Si falla la red, se conserva y se ofrece reintentar.
  conectar(conexion)
    .catch((e) => {
      if (e.status === 401 || e.status === 403) {
        guardarLocal('conexion', null);
        pedirConexion(new Error('La clave guardada ya no sirve (ha caducado o se ha borrado en GitHub). Pega una nueva.'));
      } else {
        mostrarError(new Error('No se ha podido conectar con GitHub. Comprueba la conexión a internet y pulsa Reintentar. La clave sigue guardada.'));
        $('btnReintentar').hidden = false;
      }
    })
    .finally(fin);
}

// Comprueba que el navegador guarda de verdad la clave. En modo privado, o en el navegador
// que abren WhatsApp, Gmail, etc. por dentro, se borra al cerrar y la pediría siempre.
function claveRecordada() {
  try {
    return localStorage.getItem('conexion') !== null;
  } catch {
    return false;
  }
}

async function pedirAlmacenamientoPersistente() {
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
  } catch {
    /* no disponible en este navegador */
  }
}

iniciar();
