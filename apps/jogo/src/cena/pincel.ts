// Vocabulário de desenho da fábrica: chapado, luz vindo da esquerda, duas ou três tintas por peça.
// Nada aqui guarda estado: a mesma entrada dá o mesmo desenho, então voltar no tempo redesenha igual.
//
// As cores seguem a fábrica de verdade: tubo de água verde, ar comprimido azul, eletroduto cinza-escuro e parte
// móvel de máquina laranja (NBR 6493 e NR-26); painel elétrico em cinza Munsell N6.5.

export const COR = {
  parede: '#ebe5d6', paredeSombra: '#ddd5c2', barrado: '#86a898', barradoEscuro: '#4d7a6a', rodape: '#33574b',
  piso: '#b9b3a4', pisoEscuro: '#9d9788', pisoJunta: '#a8a293', faixa: '#f4f1e6',
  ceu: '#bfe0e6', ceuClaro: '#dcf0ef', caixilho: '#5d6b68',
  aco: '#a9b0ae', acoClaro: '#c9cfcc', acoEscuro: '#7b8482', fundoTanque: '#56625f', tinta: '#1d2422',
  agua: '#2f93b4', aguaClara: '#5ab4cc', aguaEscura: '#1f7896',
  tubo: '#2c8a57', tuboClaro: '#4aa974', tuboEscuro: '#1d6b40', ar: '#3268a8', eletro: '#4a5250',
  laranja: '#e2601c', laranjaClaro: '#f58442', laranjaEscuro: '#b34510',
  maquina: '#2f6a58', maquinaClara: '#478570', maquinaEscura: '#1f4b3e',
  painel: '#a7aaa7', painelClaro: '#c2c5c1', painelEscuro: '#838784',
  verde: '#22b35e', vermelho: '#d63a2c', ambar: '#f0a21a', refri: '#c9701a', refriClaro: '#e2933a', vidro: '#d5e6df',
};

export type Ctx = CanvasRenderingContext2D;

export interface Vista {
  c: Ctx;
  /** Retângulo visível, em unidades da cena. O piso fica em y = 0. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Um pixel da tela em unidades da cena. */
  px: number;
  /** Relógio da animação, em segundos. */
  t: number;
  dias: number;
}

export function ret(c: Ctx, cor: string, x: number, y: number, w: number, h: number, r = 0) {
  c.fillStyle = cor;
  if (!r) return c.fillRect(x, y, w, h);
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

export function forma(c: Ctx, cor: string, pontos: number[]) {
  c.fillStyle = cor;
  c.beginPath();
  for (let i = 0; i < pontos.length; i += 2) c.lineTo(pontos[i], pontos[i + 1]);
  c.closePath();
  c.fill();
}

export function disco(c: Ctx, cor: string, x: number, y: number, rx: number, ry = rx) {
  c.fillStyle = cor;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
}

export function risco(c: Ctx, cor: string, largura: number, pontos: number[]) {
  c.strokeStyle = cor;
  c.lineWidth = largura;
  c.lineJoin = 'round';
  c.beginPath();
  for (let i = 0; i < pontos.length; i += 2) c.lineTo(pontos[i], pontos[i + 1]);
  c.stroke();
}

export function letra(c: Ctx, texto: string, x: number, y: number, tam: number, cor: string, alinha: CanvasTextAlign = 'center', peso = 700) {
  c.font = `${peso} ${tam}px "National Park Variable", sans-serif`;
  c.textAlign = alinha;
  c.textBaseline = 'middle';
  c.fillStyle = cor;
  c.fillText(texto, x, y);
}

const alfa = (c: Ctx, a: number, f: () => void) => {
  c.save();
  c.globalAlpha *= a;
  f();
  c.restore();
};

/** Parede, janelas basculantes, tubulação ao fundo e piso. */
export function galpao(v: Vista, setor?: string, setorX = 0) {
  const { c, x0, x1, y0, y1 } = v;
  const w = x1 - x0;
  ret(c, COR.parede, x0, y0, w, -y0);
  ret(c, COR.paredeSombra, x0, y0, w, Math.max(0, -330 - y0));
  ret(c, COR.acoEscuro, x0, -334, w, 5);

  for (let x = Math.floor(x0 / 210) * 210 + 12; x < x1; x += 210) {
    ret(c, COR.caixilho, x, -318, 170, 92);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        const jx = x + 5 + i * 41;
        const jy = -313 + j * 29;
        ret(c, j === 0 ? COR.ceuClaro : COR.ceu, jx, jy, 37, 25);
        forma(c, '#ffffff55', [jx + 6, jy + 25, jx + 20, jy, jx + 28, jy, jx + 14, jy + 25]);
      }
    ret(c, COR.paredeSombra, x - 4, -226, 178, 6);
    // Sol entrando: cai na parede e no piso
    alfa(c, 0.5, () => forma(c, '#fffaf0', [x + 34, -216, x + 204, -216, x + 236, -128, x + 66, -128]));
  }

  ret(c, COR.eletro, x0, -206, w, 5);
  ret(c, COR.ar, x0, -194, w, 7);
  ret(c, '#5b8bc4', x0, -194, w, 2);
  for (let x = Math.floor(x0 / 105) * 105 + 100; x < x1; x += 105) ret(c, COR.acoEscuro, x, -210, 5, 27);

  ret(c, COR.barrado, x0, -122, w, 122);
  ret(c, COR.barradoEscuro, x0, -126, w, 5);
  for (let x = Math.floor(x0 / 210) * 210 + 12; x < x1; x += 210) alfa(c, 0.16, () => forma(c, '#fffaf0', [x + 68, -121, x + 238, -121, x + 276, -14, x + 106, -14]));
  ret(c, COR.rodape, x0, -14, w, 14);

  ret(c, COR.piso, x0, 0, w, y1);
  ret(c, COR.pisoEscuro, x0, 0, w, 5);
  for (let x = Math.floor(x0 / 160) * 160; x < x1; x += 160) risco(c, COR.pisoJunta, 1.5, [x, 5, x * 1.12, y1]);
  ret(c, COR.faixa, x0, 34, w, 7);

  if (!setor) return; // tem máquina na frente desta parede
  letra(c, setor, setorX, -66, 44, '#75998a', 'center', 800);

  // Placa da segurança do trabalho
  const px = -440;
  ret(c, COR.tinta, px - 2, -112, 124, 74, 4);
  ret(c, '#f7f5ec', px, -110, 120, 70, 3);
  ret(c, COR.maquina, px, -110, 120, 20, 3);
  letra(c, 'SEGURANÇA', px + 60, -99, 12, '#fff');
  letra(c, String(v.dias), px + 60, -72, 25, COR.tinta, 'center', 800);
  letra(c, 'dias sem acidente', px + 60, -50, 11, COR.tinta, 'center', 600);

  // Armário e extintor
  ret(c, COR.vermelho, 470, -88, 20, 46, 5);
  ret(c, '#a82a1f', 483, -86, 7, 43, 3);
  ret(c, COR.tinta, 475, -97, 10, 10, 2);
  risco(c, COR.tinta, 3, [484, -93, 495, -84, 494, -58]);
  forma(c, COR.vermelho, [466, -122, 494, -122, 480, -104]);
}

/** Torre de sinalização: vermelho parou, âmbar esperando, verde produzindo. */
export function torre(v: Vista, x: number, estado: 'parada' | 'esperando' | 'rodando') {
  const { c } = v;
  ret(c, COR.painelEscuro, x - 26, -122, 52, 122);
  ret(c, COR.painel, x - 26, -122, 44, 122);
  ret(c, COR.painelClaro, x - 22, -117, 35, 70);
  ret(c, COR.tinta, x + 5, -88, 3, 14);
  forma(c, COR.ambar, [x - 8, -108, x - 16, -94, x, -94]);
  ret(c, COR.tinta, x - 9, -104, 2, 6);
  for (let i = 0; i < 4; i++) ret(c, COR.painelEscuro, x - 18, -38 + i * 7, 28, 3);
  ret(c, COR.tinta, x - 3, -138, 6, 16);
  const luz = (y: number, cor: string, acesa: boolean) => {
    if (acesa) alfa(c, 0.28, () => disco(c, cor, x, y + 8, 30, 24));
    ret(c, acesa ? cor : '#5a615f', x - 10, y, 20, 16);
    ret(c, acesa ? '#ffffff66' : '#ffffff1f', x - 7, y, 4, 16);
  };
  luz(-190, COR.vermelho, estado === 'parada');
  luz(-173, COR.ambar, estado === 'esperando');
  luz(-156, COR.verde, estado === 'rodando');
  ret(c, COR.tinta, x - 11, -195, 22, 5, 2);
}

/** Tubo reto com flanges nas pontas. */
export function tubo(c: Ctx, xa: number, ya: number, xb: number, yb: number, d = 16) {
  const deitado = ya === yb;
  const [x, y] = [Math.min(xa, xb), Math.min(ya, yb)];
  const comp = deitado ? Math.abs(xb - xa) : Math.abs(yb - ya);
  if (deitado) {
    ret(c, COR.tubo, x, y - d / 2, comp, d);
    ret(c, COR.tuboClaro, x, y - d / 2 + 2, comp, 3);
    ret(c, COR.tuboEscuro, x, y + d / 2 - 4, comp, 4);
  } else {
    ret(c, COR.tubo, x - d / 2, y, d, comp);
    ret(c, COR.tuboClaro, x - d / 2 + 2, y, 3, comp);
    ret(c, COR.tuboEscuro, x + d / 2 - 4, y, 4, comp);
  }
}

export function flange(c: Ctx, x: number, y: number, deitado: boolean, d = 16) {
  if (deitado) ret(c, COR.tuboEscuro, x - 3, y - d / 2 - 4, 6, d + 8, 1);
  else ret(c, COR.tuboEscuro, x - d / 2 - 4, y - 3, d + 8, 6, 1);
}

export interface Tanque {
  x: number;
  largura: number;
  topo: number;
  fundo: number;
  volume: number;
  /** Jato caindo dentro: posição e força 0..1. */
  jato: { x: number; y: number; forca: number };
  derramando: boolean;
  boias: { nivel: number; nome: string; molhada: boolean; lado: -1 | 1 }[];
  /** Faixa verde da régua de nível. */
  faixa: [number, number];
}

/** Tanque em corte: frente aberta para ver a água. */
export function tanqueEmCorte(v: Vista, q: Tanque) {
  const { c, t } = v;
  const { x, largura: w, topo, fundo, volume } = q;
  const h = fundo - topo;
  const nivel = fundo - h * volume;
  const esq = x - w / 2;

  for (const px of [esq + 12, x + w / 2 - 24]) {
    ret(c, COR.acoEscuro, px, fundo, 12, -fundo);
    ret(c, COR.acoClaro, px, fundo, 4, -fundo);
    ret(c, COR.tinta, px - 4, -5, 20, 5);
  }
  risco(c, COR.acoEscuro, 4, [esq + 20, -8, x + w / 2 - 18, fundo + 8]);

  ret(c, COR.fundoTanque, esq, topo, w, h);
  for (let i = 1; i < 4; i++) ret(c, '#4d5956', esq + (w * i) / 4, topo, 2, h);
  ret(c, '#63706d', esq + 8, topo, 14, h);

  const onda = (px: number) => Math.sin(px * 0.06 + t * 3.1) * 1.6 + Math.sin(px * 0.11 - t * 4.3) * (0.8 + q.jato.forca * 1.8);
  if (volume > 0.002) {
    const superficie = (cor: string, desce: number) => {
      c.fillStyle = cor;
      c.beginPath();
      c.moveTo(esq, fundo);
      for (let px = 0; px < w + 6; px += 6) c.lineTo(esq + Math.min(px, w), Math.min(fundo, nivel + desce + onda(px)));
      c.lineTo(esq + w, fundo);
      c.fill();
    };
    superficie(COR.aguaClara, 0);
    superficie(COR.agua, 6);
    c.save();
    c.beginPath();
    c.rect(esq, nivel + 8, w, Math.max(0, fundo - nivel - 8));
    c.clip();
    ret(c, COR.aguaEscura, esq, fundo - 26, w, 26);
    if (q.jato.forca > 0.05)
      for (let i = 0; i < 12; i++) {
        const f = (t * 0.9 + i * 0.37) % 1;
        disco(c, '#9ed6e2', q.jato.x + Math.sin(i * 9.1) * 22 * (0.4 + f), nivel + 62 - f * 58, 1.5 + (i % 3));
      }
    c.restore();
  }

  if (q.jato.forca > 0.02) {
    const l = 13 * q.jato.forca;
    ret(c, COR.aguaClara, q.jato.x - l / 2, q.jato.y, l, nivel - q.jato.y + 3);
    ret(c, '#a9dde8', q.jato.x - l / 2 + 2, q.jato.y, l * 0.25, nivel - q.jato.y + 2);
    for (let i = 0; i < 6; i++) {
      const f = (t * 2.2 + i / 6) % 1;
      disco(c, '#a9dde8', q.jato.x + (i - 2.5) * 6 * (0.5 + f), nivel - Math.sin(f * Math.PI) * 12, 2);
    }
  }

  for (const b of q.boias) {
    const y = fundo - h * b.nivel;
    const bx = b.lado < 0 ? esq + 4 : x + w / 2 - 4;
    const ang = b.molhada ? 0.1 : 0.95;
    const ponta = [bx - b.lado * 34 * Math.cos(ang), y + 34 * Math.sin(ang)];
    risco(c, COR.tinta, 3, [bx, y, ponta[0], ponta[1]]);
    disco(c, COR.laranjaEscuro, ponta[0], ponta[1] + 1, 10);
    disco(c, COR.laranja, ponta[0] - 1, ponta[1] - 1, 9);
    disco(c, COR.laranjaClaro, ponta[0] - 3, ponta[1] - 4, 3.5);
  }

  ret(c, COR.aco, esq - 8, topo - 4, 8, h + 12);
  ret(c, COR.acoClaro, esq - 8, topo - 4, 3, h + 12);
  ret(c, COR.acoEscuro, esq + w, topo - 4, 8, h + 12);
  ret(c, COR.aco, esq - 8, fundo, w + 16, 8);
  ret(c, COR.acoClaro, esq - 13, topo - 8, 18, 7, 1);
  ret(c, COR.aco, esq + w - 5, topo - 8, 18, 7, 1);

  // Régua de nível, do lado de fora
  const rx = esq - 26;
  ret(c, '#f7f5ec', rx, topo, 14, h);
  ret(c, COR.verde, rx, fundo - h * q.faixa[1], 14, h * (q.faixa[1] - q.faixa[0]));
  for (let i = 0; i <= 10; i++) ret(c, COR.tinta, rx, fundo - (h * i) / 10 - 0.75, i % 5 ? 5 : 9, 1.5);
  forma(c, COR.tinta, [rx - 10, nivel - 6, rx + 1, nivel, rx - 10, nivel + 6]);

  if (q.derramando) {
    const cai = (bx: number, lado: number) => {
      c.fillStyle = COR.aguaClara;
      c.beginPath();
      c.moveTo(bx, topo - 9);
      c.quadraticCurveTo(bx + lado * 22, topo - 12, bx + lado * 22, topo + 24);
      c.lineTo(bx + lado * (24 + Math.sin(t * 9) * 2), 4);
      c.lineTo(bx + lado * 6, 4);
      c.lineTo(bx + lado * 8, topo + 20);
      c.fill();
      for (let i = 0; i < 7; i++) {
        const f = (t * 1.7 + i / 7) % 1;
        disco(c, '#a9dde8', bx + lado * (14 + (i - 3) * 9 * f), 2 - Math.sin(f * Math.PI) * 20, 2.5);
      }
    };
    disco(c, COR.agua, x, 12, w * 0.95, 11);
    disco(c, COR.aguaClara, x - 14, 10, w * 0.7, 6);
    cai(esq - 10, -1);
    cai(esq + w + 10, 1);
  }
}

/** Plaqueta gravada com o nome do sinal e a lâmpada dele. Sempre do mesmo tamanho na tela. */
export function plaqueta(v: Vista, nome: string, ligado: boolean, x: number, y: number, alvoX: number, alvoY: number) {
  const { c } = v;
  const px = v.px * (v.px > 1.6 ? 0.85 : 1); // cena encolhida no celular
  const tam = 13 * px;
  c.font = `500 ${tam}px "JetBrains Mono", monospace`;
  const w = c.measureText(nome).width + 38 * px;
  const h = 24 * px;
  const esq = Math.max(v.x0 + 6 * px, Math.min(v.x1 - w - 6 * px, x - w / 2));
  risco(c, COR.tinta, 1.5 * px, [esq + w / 2, y, alvoX, alvoY]);
  disco(c, COR.tinta, alvoX, alvoY, 3 * px);
  ret(c, COR.tinta, esq, y - h / 2, w, h, 4 * px);
  if (ligado) disco(c, '#22b35e66', esq + 13 * px, y, 9 * px);
  disco(c, ligado ? '#3be07f' : '#4c5653', esq + 13 * px, y, 5 * px);
  c.font = `500 ${tam}px "JetBrains Mono", monospace`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = '#f4f1e6';
  c.fillText(nome, esq + 28 * px, y + 0.5 * px);
}
