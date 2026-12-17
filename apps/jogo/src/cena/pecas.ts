// Peças que mais de uma cena usa: garrafa, esteira, encaixotamento e o braço de quem aperta botão.
import type { Encaixe } from 'fabrica';
import { COR, disco, flange, forma, ret, risco, type Ctx, type Vista } from './pincel.ts';

/** Pixels da cena por metro, nas fases de garrafa. */
export const ESCALA = 340;

/** Esteira de frente, de `de` até `ate`. `andado` é quanto a correia já correu, em unidades da cena. */
export function esteira(v: Vista, y: number, andado: number, de = v.x0, ate = v.x1, passo = 26) {
  const { c } = v;
  de = Math.max(de, v.x0);
  const fim = ate >= v.x1;
  ate = Math.min(ate, v.x1);
  for (let x = Math.floor(de / 150) * 150 + 60; x < ate - 8; x += 150) {
    if (x < de) continue;
    ret(c, COR.acoEscuro, x, y + 20, 10, -y - 20);
    ret(c, COR.acoClaro, x, y + 20, 3, -y - 20);
    ret(c, COR.tinta, x - 5, -5, 20, 5);
  }
  if (y < -50) ret(c, COR.acoEscuro, de, -34, ate - de - (fim ? 0 : 30), 5);
  ret(c, COR.tinta, de, y, ate - de, 7);
  for (let x = Math.floor(de / passo) * passo + (andado % passo); x < ate - 3; x += passo) if (x >= de) ret(c, '#4b5552', x, y, 3, 7);
  ret(c, COR.maquina, de, y + 7, ate - de, 17);
  ret(c, COR.maquinaClara, de, y + 7, ate - de, 3);
  const a = andado / 6;
  const rolete = (x: number, r: number) => {
    disco(c, COR.maquinaEscura, x, y + 16, r);
    risco(c, COR.laranja, 2.5, [x - Math.cos(a) * (r - 1), y + 16 - Math.sin(a) * (r - 1), x + Math.cos(a) * (r - 1), y + 16 + Math.sin(a) * (r - 1)]);
  };
  for (let x = Math.floor(de / 50) * 50 + 25; x < ate - 14; x += 50) if (x > de + 6) rolete(x, 6);
  if (!fim) {
    disco(c, COR.tinta, ate, y + 12, 12);
    rolete(ate, 8);
  }
}

export function garrafa(v: Vista, x: number, base: number, volume: number) {
  const { c, t } = v;
  const contorno = () => {
    c.beginPath();
    c.moveTo(x - 19, base);
    c.lineTo(x - 19, base - 58);
    c.quadraticCurveTo(x - 19, base - 72, x - 8, base - 80);
    c.lineTo(x - 8, base - 96);
    c.lineTo(x + 8, base - 96);
    c.lineTo(x + 8, base - 80);
    c.quadraticCurveTo(x + 19, base - 72, x + 19, base - 58);
    c.lineTo(x + 19, base);
    c.closePath();
  };
  c.save();
  contorno();
  c.fillStyle = COR.vidro;
  c.fill();
  c.clip();
  // 1 = marca, no ombro da garrafa; acima disso sobe pelo gargalo
  const alto = volume <= 1 ? volume * 74 : 74 + Math.min(1, (volume - 1) / 0.12) * 22;
  ret(c, COR.refri, x - 20, base - alto, 40, alto);
  if (volume > 0.02) ret(c, volume < 0.99 ? '#f3d9a8' : COR.refriClaro, x - 20, base - alto - 2, 40, 5);
  if (volume > 0.05) for (let i = 0; i < 5; i++) disco(c, COR.refriClaro, x - 12 + i * 6, base - ((t * 26 + i * 17) % Math.max(6, alto - 4)), 1.4);
  ret(c, '#ffffff70', x - 14, base - 66, 4, 58);
  c.restore();
  contorno();
  c.strokeStyle = '#6f8a80';
  c.lineWidth = 2;
  c.stroke();
  ret(c, '#f7f5ec', x - 19, base - 48, 38, 22);
  ret(c, COR.maquina, x - 19, base - 48, 38, 5);
  if (volume > 1.1) {
    ret(c, COR.refriClaro, x - 11, base - 98, 4, 70, 2);
    ret(c, COR.refriClaro, x + 8, base - 98, 4, 92, 2);
    disco(c, '#f3d9a8', x, base - 99, 12, 5);
  }
}

/** Garrafa com tampa, tamanho e inclinação. */
export function garrafaEm(v: Vista, x: number, base: number, volume: number, tampa: boolean, k = 1, giro = 0) {
  const { c } = v;
  c.save();
  c.translate(x, base);
  c.rotate(giro);
  c.scale(k, k);
  garrafa(v, 0, 0, volume);
  if (tampa) {
    ret(c, COR.vermelho, -11, -107, 22, 14, 3);
    ret(c, '#ea6a5d', -11, -107, 22, 4, 3);
  }
  c.restore();
}

/** Sensor fotoelétrico: cabeça, lâmpada e feixe na horizontal. */
export function feixe(c: Ctx, x: number, y: number, ate: number, ligado: boolean) {
  const lado = ate < x ? 1 : -1;
  ret(c, COR.tinta, lado > 0 ? x : x - 20, y - 7, 20, 15, 3);
  disco(c, ligado ? COR.verde : COR.vermelho, x + lado * 4, y, 3);
  risco(c, ligado ? '#22b35ecc' : '#d63a2c88', 2, [x, y, ate, y]);
}

const PAPELAO = { claro: '#d3a56a', meio: '#bd8c50', escuro: '#946a38' };

/** A ponta da esteira, as garrafas caindo e as caixas andando embaixo. `s` = unidades da cena por metro. */
export function encaixotamento(v: Vista, e: Encaixe, ponta: number, topo: number, capacidade: number, s: number) {
  const { c } = v;
  const colunas = capacidade / 2;
  const k = 0.55;
  const vao = 23;
  const larg = colunas * vao + 12;
  const piso = -32;
  const base = piso - 4;
  const alto = 46;
  esteira(v, piso, e.caixas[0].x * s + s * 10, ponta - 1.3 * s, v.x1, 0.075 * s);

  const lugar = (i: number) => ({ dx: ((i % colunas) - (colunas - 1) / 2) * vao, y: base - (i < colunas ? 9 : 0) });
  for (const cx of e.caixas) {
    const x = ponta + cx.x * s;
    if (x < ponta - 1.3 * s + larg / 2) continue;
    ret(c, PAPELAO.escuro, x - larg / 2 + 4, piso - alto - 9, larg - 4, alto, 1);
    const desenharAte = Math.min(cx.n, capacidade);
    for (let i = 0; i < desenharAte; i++) garrafaEm(v, x + lugar(i).dx, lugar(i).y, 1, true, k);
    if (cx.n > capacidade) garrafaEm(v, x + 4, piso - alto - 22, 1, true, k, 1.25);
    ret(c, PAPELAO.claro, x - larg / 2, piso - alto, larg, alto, 1);
    ret(c, PAPELAO.meio, x - larg / 2, piso - 7, larg, 7);
    ret(c, '#e9d3a6', x - 6, piso - alto, 12, alto);
    for (let i = 0; i < capacidade; i++) disco(c, i < cx.n ? COR.maquina : '#ab7c43', x - ((capacidade - 1) / 2 - i) * 9, piso - 20, 3);
  }

  const embaixo = e.caixas.find((x) => Math.abs(x.x) < 0.1);
  e.caindo.forEach((t, i) => {
    const f = Math.min(1, t / 0.25);
    const destino = embaixo ? lugar(Math.min(embaixo.n + i, capacidade - 1)) : { dx: 0, y: base };
    garrafaEm(v, ponta - 12 + (destino.dx + 12) * f, topo + (destino.y - topo) * f * f, 1, true, k);
  });
  if (e.noChao) {
    garrafaEm(v, ponta + 26, piso - 8, 0.3, true, k, -1.5);
    for (let i = 0; i < 7; i++) forma(c, '#d5e6df', [ponta - 34 + i * 11, piso, ponta - 30 + i * 11, piso - 5 - (i % 3) * 3, ponta - 26 + i * 11, piso]);
    ret(c, COR.refri, ponta - 40, piso - 2, 84, 3, 1);
  }
}

/** Braço de quem está na frente da máquina: entra pela borda de baixo e aperta em (x, y). */
export function braco(v: Vista, x: number, y: number, deX: number) {
  const { c } = v;
  const fim = v.y1 + 30;
  const comp = Math.hypot(deX - x, fim - y);
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(fim - y, deX - x) - Math.PI / 2);
  forma(c, '#35558a', [-15, 52, 15, 52, 22, comp, -22, comp]);
  forma(c, '#4a6da8', [-15, 52, -7, 52, -11, comp, -22, comp]);
  ret(c, '#8f6f3e', -16, 42, 32, 14, 3);
  ret(c, '#d9b376', -14, 6, 28, 40, 9);
  ret(c, '#c29a5c', 8, 18, 12, 20, 6);
  ret(c, '#e6c68f', -8, -5, 13, 26, 6);
  c.restore();
}

/** Poste de sensor, com base parafusada. */
export function poste(c: Ctx, x: number, topo: number, base: number) {
  ret(c, COR.acoEscuro, x - 3, topo, 7, base - topo);
  ret(c, COR.acoClaro, x - 3, topo, 2, base - topo);
  flange(c, x, base - 3, false, 4);
}
