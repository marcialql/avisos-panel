// Lógica pura del panel: no toca la red ni la página, para poder probarla.
// Cada operación recibe los datos y devuelve datos nuevos; nunca modifica los recibidos.

export const ESTADOS = ['asignado', 'en_curso', 'resuelto', 'cerrado'];

export const NOMBRE_ESTADO = {
  asignado: 'Enviado, sin respuesta',
  en_curso: 'En curso',
  resuelto: 'Resuelto',
  cerrado: 'Cerrado',
};

// "cerrado" es definitivo: un aviso cerrado no se reabre, se abre otro.
export const TRANSICIONES = {
  asignado: ['en_curso', 'resuelto', 'cerrado'],
  en_curso: ['resuelto', 'cerrado'],
  resuelto: ['cerrado', 'en_curso'],
  cerrado: [],
};

export const DIAS_RECORDATORIO = 3;

export class ErrorAviso extends Error {}

export function datosVacios() {
  return { siguiente: 1, avisos: [] };
}

export function puedeTransicionar(desde, hacia) {
  return (TRANSICIONES[desde] || []).includes(hacia);
}

function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim();
}

// Acepta "600 11 22 33", "+34 600...", "0034600..."; los de 9 cifras se dan por españoles.
export function normalizarTelefono(telefono) {
  let t = String(telefono || '').replace(/[\s+().-]/g, '');
  if (t.startsWith('00')) t = t.slice(2);
  if (/^[6789]\d{8}$/.test(t)) t = '34' + t;
  if (!/^\d{10,15}$/.test(t)) throw new ErrorAviso('Teléfono no válido: ' + telefono);
  return t;
}

export function enlaceWhatsApp(telefono, texto) {
  return 'https://wa.me/' + normalizarTelefono(telefono) + '?text=' + encodeURIComponent(texto);
}

export function codigoDe(numero) {
  return 'AV-' + String(numero).padStart(4, '0');
}

// Qué significa la respuesta del proveedor. Devuelve el estado al que pasa, o null si es solo un comentario.
const PALABRAS = [
  ['RESUELTO', 'resuelto'],
  ['HECHO', 'resuelto'],
  ['TERMINADO', 'resuelto'],
  ['EN CURSO', 'en_curso'],
  ['ACEPTO', 'en_curso'],
  ['DE ACUERDO', 'en_curso'],
  ['CONFORME', 'en_curso'],
  ['RECIBIDO', 'en_curso'],
  ['ENTERADO', 'en_curso'],
  ['OKEY', 'en_curso'],
  ['OK', 'en_curso'],
  ['VALE', 'en_curso'],
];

export function interpretarRespuesta(texto) {
  const crudo = String(texto || '');
  if (/👍|✅/u.test(crudo)) return 'en_curso';
  const n = normalizar(crudo)
    .replace(/^AV-\d{4,}\b/, '')
    .replace(/[^A-Z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Respuesta al recordatorio "¿Está resuelto? SI / NO".
  if (n === 'SI' || n.startsWith('SI ')) return 'resuelto';
  if (n === 'NO' || n.startsWith('NO ')) return null;
  for (const [clave, estado] of PALABRAS) {
    if (n === clave || n.startsWith(clave + ' ')) return estado;
  }
  return null;
}

export function saludo(aviso) {
  return `Buenas, ${aviso.destinatario.nombre}.`;
}

export function textoAviso(aviso) {
  const lineas = [saludo(aviso), '', `Aviso ${aviso.codigo}`];
  if (aviso.comunidad) lineas.push(`Comunidad: ${aviso.comunidad}`);
  lineas.push('', aviso.texto, '');
  if (aviso.tipo === 'encargo') {
    lineas.push(`Encargo de ${aviso.creadoPor}. Responde OK al recibirlo y HECHO al terminarlo.`);
  } else {
    lineas.push('Por favor, responda OK si se encarga y RESUELTO cuando esté terminado.');
  }
  return lineas.join('\n');
}

export function textoRecordatorio(aviso) {
  return [
    saludo(aviso),
    '',
    `Recordatorio del aviso ${aviso.codigo}` + (aviso.comunidad ? ` (${aviso.comunidad})` : ''),
    '',
    aviso.texto,
    '',
    '¿Está resuelto? Responda SI o NO.',
  ].join('\n');
}

function buscar(datos, codigo) {
  const aviso = datos.avisos.find((a) => a.codigo === codigo);
  if (!aviso) throw new ErrorAviso('No existe el aviso ' + codigo);
  return aviso;
}

function conAviso(datos, codigo, cambiar) {
  buscar(datos, codigo);
  return {
    ...datos,
    avisos: datos.avisos.map((a) => (a.codigo === codigo ? cambiar(structuredClone(a)) : a)),
  };
}

function requerir(valor, mensaje) {
  if (!String(valor || '').trim()) throw new ErrorAviso(mensaje);
  return String(valor).trim();
}

// Crea un aviso a un proveedor (tipo "incidencia") o un encargo a un compañero (tipo "encargo").
// destinatario = { nombre, telefono }. Se registra como enviado porque el WhatsApp se abre justo después.
export function crearAviso(datos, { tipo = 'incidencia', destinatario, comunidad, texto, quien, ahora }) {
  if (!['incidencia', 'encargo'].includes(tipo)) throw new ErrorAviso('Tipo no válido');
  if (!destinatario || !destinatario.nombre) {
    throw new ErrorAviso(tipo === 'encargo' ? 'Elige el compañero' : 'Elige el proveedor');
  }
  if (tipo === 'incidencia') requerir(comunidad, 'Elige la comunidad');
  const cuerpo = requerir(texto, 'Escribe el aviso');
  const autor = requerir(quien, 'Indica quién eres');
  const fecha = ahora || new Date().toISOString();
  const aviso = {
    codigo: codigoDe(datos.siguiente),
    tipo,
    comunidad: comunidad ? String(comunidad).trim() : '',
    destinatario: { nombre: destinatario.nombre, telefono: normalizarTelefono(destinatario.telefono) },
    texto: cuerpo,
    estado: 'asignado',
    creadoPor: autor,
    creadoEn: fecha,
    actualizadoEn: fecha,
    eventos: [{ fecha, quien: autor, tipo: 'enviado', nota: 'Enviado por WhatsApp a ' + destinatario.nombre }],
  };
  return {
    datos: { ...datos, siguiente: datos.siguiente + 1, avisos: [...datos.avisos, aviso] },
    aviso,
  };
}

export function cambiarEstado(datos, codigo, hacia, { quien, nota = '', ahora } = {}) {
  const autor = requerir(quien, 'Indica quién eres');
  const fecha = ahora || new Date().toISOString();
  return conAviso(datos, codigo, (a) => {
    if (!puedeTransicionar(a.estado, hacia)) {
      throw new ErrorAviso(`No se puede pasar de "${NOMBRE_ESTADO[a.estado]}" a "${NOMBRE_ESTADO[hacia] || hacia}"`);
    }
    a.eventos.push({ fecha, quien: autor, tipo: 'estado', de: a.estado, a: hacia, nota: String(nota).trim() });
    a.estado = hacia;
    a.actualizadoEn = fecha;
    return a;
  });
}

// Guarda lo que contestó el destinatario, tal cual, y aplica el estado si la respuesta lo indica.
export function registrarRespuesta(datos, codigo, texto, { quien, ahora } = {}) {
  const autor = requerir(quien, 'Indica quién eres');
  const respuesta = requerir(texto, 'Pega la respuesta recibida');
  const fecha = ahora || new Date().toISOString();
  const propuesto = interpretarRespuesta(respuesta);
  let cambio = null;
  const nuevos = conAviso(datos, codigo, (a) => {
    a.eventos.push({ fecha, quien: autor, tipo: 'respuesta', de: a.destinatario.nombre, nota: respuesta });
    if (propuesto && propuesto !== a.estado && puedeTransicionar(a.estado, propuesto)) {
      a.eventos.push({ fecha, quien: autor, tipo: 'estado', de: a.estado, a: propuesto, nota: 'Por la respuesta recibida' });
      cambio = propuesto;
      a.estado = propuesto;
    }
    a.actualizadoEn = fecha;
    return a;
  });
  return { datos: nuevos, cambio };
}

export function comentar(datos, codigo, texto, { quien, ahora } = {}) {
  const autor = requerir(quien, 'Indica quién eres');
  const nota = requerir(texto, 'Escribe la nota');
  const fecha = ahora || new Date().toISOString();
  return conAviso(datos, codigo, (a) => {
    a.eventos.push({ fecha, quien: autor, tipo: 'nota', nota });
    a.actualizadoEn = fecha;
    return a;
  });
}

export function registrarRecordatorio(datos, codigo, { quien, ahora } = {}) {
  const autor = requerir(quien, 'Indica quién eres');
  const fecha = ahora || new Date().toISOString();
  return conAviso(datos, codigo, (a) => {
    if (a.estado === 'cerrado' || a.estado === 'resuelto') throw new ErrorAviso('Ese aviso ya no necesita recordatorio');
    a.eventos.push({ fecha, quien: autor, tipo: 'recordatorio', nota: 'Recordatorio enviado por WhatsApp' });
    a.actualizadoEn = fecha;
    return a;
  });
}

// Avisos pendientes (enviados o en curso) sin ninguna novedad en los últimos días.
export function pendientesDeRecordatorio(datos, ahora = new Date(), dias = DIAS_RECORDATORIO) {
  const limite = new Date(ahora).getTime() - dias * 24 * 60 * 60 * 1000;
  return datos.avisos.filter(
    (a) => (a.estado === 'asignado' || a.estado === 'en_curso') && new Date(a.actualizadoEn).getTime() <= limite,
  );
}

export function anadirProveedor(proveedores, { nombre, telefono, oficio = '' }) {
  const n = requerir(nombre, 'Escribe el nombre del proveedor');
  const t = normalizarTelefono(telefono);
  if (proveedores.some((p) => p.telefono === t)) throw new ErrorAviso('Ese teléfono ya está dado de alta');
  return [...proveedores, { nombre: n, telefono: t, oficio: String(oficio).trim() }].sort((a, b) =>
    a.nombre.localeCompare(b.nombre, 'es'),
  );
}

// Mensaje de commit: queda en el historial de GitHub y sirve de registro.
export function mensajeCommit(accion, codigo, quien) {
  return `${codigo ? codigo + ': ' : ''}${accion} (${quien})`;
}
