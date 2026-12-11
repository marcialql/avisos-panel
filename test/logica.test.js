import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  datosVacios,
  crearAviso,
  cambiarEstado,
  registrarRespuesta,
  comentar,
  registrarRecordatorio,
  pendientesDeRecordatorio,
  interpretarRespuesta,
  normalizarTelefono,
  enlaceWhatsApp,
  anadirProveedor,
  textoAviso,
  textoRecordatorio,
  ErrorAviso,
} from '../js/logica.js';

const proveedor = { nombre: 'Fontanería Pérez', telefono: '600 11 22 33' };
const base = { destinatario: proveedor, comunidad: 'C.p. Ejemplo (0000001)', texto: 'Fuga en el garaje', quien: 'Luis' };

test('crear un aviso le da código, estado enviado y un evento', () => {
  const d0 = datosVacios();
  const { datos, aviso } = crearAviso(d0, { ...base, ahora: '2026-12-01T10:00:00Z' });
  assert.equal(aviso.codigo, 'AV-0001');
  assert.equal(aviso.estado, 'asignado');
  assert.equal(aviso.destinatario.telefono, '34600112233');
  assert.equal(datos.siguiente, 2);
  assert.equal(aviso.eventos.length, 1);
  assert.equal(d0.avisos.length, 0, 'no modifica los datos de entrada');
  const { aviso: a2 } = crearAviso(datos, base);
  assert.equal(a2.codigo, 'AV-0002');
});

test('crear exige proveedor, comunidad, texto y autor', () => {
  const d = datosVacios();
  assert.throws(() => crearAviso(d, { ...base, destinatario: null }), ErrorAviso);
  assert.throws(() => crearAviso(d, { ...base, comunidad: '' }), /comunidad/);
  assert.throws(() => crearAviso(d, { ...base, texto: '  ' }), /aviso/);
  assert.throws(() => crearAviso(d, { ...base, quien: '' }), /quién/);
});

test('un encargo a un compañero no necesita comunidad', () => {
  const { aviso } = crearAviso(datosVacios(), {
    tipo: 'encargo',
    destinatario: { nombre: 'Ana', telefono: '34600000009' },
    texto: 'Llamar al presidente',
    quien: 'Pablo',
  });
  assert.equal(aviso.tipo, 'encargo');
  assert.match(textoAviso(aviso), /HECHO/);
});

test('respuestas: ok y vale pasan a en curso; resuelto y sí lo resuelven; no es comentario', () => {
  assert.equal(interpretarRespuesta('Ok'), 'en_curso');
  assert.equal(interpretarRespuesta('vale, voy el martes'), 'en_curso');
  assert.equal(interpretarRespuesta('👍'), 'en_curso');
  assert.equal(interpretarRespuesta('AV-0003 resuelto'), 'resuelto');
  assert.equal(interpretarRespuesta('Sí'), 'resuelto');
  assert.equal(interpretarRespuesta('No, falta material'), null);
  assert.equal(interpretarRespuesta('Mañana le digo'), null);
  assert.equal(interpretarRespuesta('okupa en el bajo'), null);
});

test('registrar la respuesta guarda el texto y cambia el estado', () => {
  let { datos } = crearAviso(datosVacios(), base);
  let r = registrarRespuesta(datos, 'AV-0001', 'vale', { quien: 'Luis' });
  assert.equal(r.cambio, 'en_curso');
  r = registrarRespuesta(r.datos, 'AV-0001', 'Ya está arreglado, RESUELTO no', { quien: 'Luis' });
  assert.equal(r.cambio, null, 'una frase larga no cambia el estado');
  r = registrarRespuesta(r.datos, 'AV-0001', 'resuelto', { quien: 'Luis' });
  const a = r.datos.avisos[0];
  assert.equal(a.estado, 'resuelto');
  assert.deepEqual(a.eventos.map((e) => e.tipo), ['enviado', 'respuesta', 'estado', 'respuesta', 'respuesta', 'estado']);
});

test('los cambios de estado respetan el orden y cerrado es definitivo', () => {
  let { datos } = crearAviso(datosVacios(), base);
  datos = cambiarEstado(datos, 'AV-0001', 'cerrado', { quien: 'Rosa', nota: 'Duplicado' });
  assert.throws(() => cambiarEstado(datos, 'AV-0001', 'en_curso', { quien: 'Rosa' }), /No se puede/);
  assert.throws(() => cambiarEstado(datos, 'AV-9999', 'cerrado', { quien: 'Rosa' }), /No existe/);
});

test('recordatorio: aparece a los 3 días sin novedades y desaparece al enviarlo', () => {
  let { datos } = crearAviso(datosVacios(), { ...base, ahora: '2026-12-01T10:00:00Z' });
  assert.equal(pendientesDeRecordatorio(datos, '2026-12-03T10:00:00Z').length, 0);
  assert.equal(pendientesDeRecordatorio(datos, '2026-12-04T10:00:00Z').length, 1);
  datos = registrarRecordatorio(datos, 'AV-0001', { quien: 'Ana', ahora: '2026-12-04T11:00:00Z' });
  assert.equal(pendientesDeRecordatorio(datos, '2026-12-05T10:00:00Z').length, 0);
  assert.equal(pendientesDeRecordatorio(datos, '2026-12-07T11:00:00Z').length, 1);
  datos = cambiarEstado(datos, 'AV-0001', 'resuelto', { quien: 'Ana' });
  assert.equal(pendientesDeRecordatorio(datos, '2026-12-20T00:00:00Z').length, 0);
});

test('notas se guardan con autor', () => {
  let { datos } = crearAviso(datosVacios(), base);
  datos = comentar(datos, 'AV-0001', 'Llamé por teléfono', { quien: 'Pablo' });
  const ev = datos.avisos[0].eventos.at(-1);
  assert.equal(ev.quien, 'Pablo');
  assert.equal(ev.nota, 'Llamé por teléfono');
});

test('teléfonos y enlace de WhatsApp', () => {
  assert.equal(normalizarTelefono('+34 611 22 33 44'), '34611223344');
  assert.equal(normalizarTelefono('0034611223344'), '34611223344');
  assert.throws(() => normalizarTelefono('123'), ErrorAviso);
  assert.equal(enlaceWhatsApp('611223344', 'Hola & adiós'), 'https://wa.me/34611223344?text=Hola%20%26%20adi%C3%B3s');
});

test('proveedores: alta ordenada y sin teléfonos repetidos', () => {
  let p = anadirProveedor([], { nombre: 'Zeta', telefono: '600000001' });
  p = anadirProveedor(p, { nombre: 'Alfa', telefono: '600000002', oficio: 'Ascensores' });
  assert.deepEqual(p.map((x) => x.nombre), ['Alfa', 'Zeta']);
  assert.throws(() => anadirProveedor(p, { nombre: 'Otro', telefono: '+34 600 000 001' }), /ya está/);
});

test('cada mensaje empieza por Buenas y el nombre del destinatario', () => {
  const { aviso } = crearAviso(datosVacios(), base);
  assert.ok(textoAviso(aviso).startsWith('Buenas, Fontanería Pérez.\n\nAviso AV-0001\n'));
  assert.ok(textoRecordatorio(aviso).startsWith('Buenas, Fontanería Pérez.\n\nRecordatorio del aviso AV-0001'));
});
