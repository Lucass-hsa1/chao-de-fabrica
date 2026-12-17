// O desenho de cada fase, a partir do mundo simulado.
import { BOMBA, ENVASE, TANQUE, type MundoBomba, type MundoEnvase, type MundoTanque } from 'fabrica';
import { COR, disco, flange, forma, galpao, letra, plaqueta, ret, risco, tanqueEmCorte, torre, tubo, type Vista } from './pincel.ts';

export interface Cena {
  /** Área que sempre cabe na tela, em unidades da cena. */
  foco: { x0: number; x1: number; y0: number; y1: number };
  desenhar(v: Vista, mundo: any, saidas: boolean[], luz: 'parada' | 'esperando' | 'rodando'): void;
}

const tanque: Cena = {
  foco: { x0: -215, x1: 215, y0: -322, y1: 46 },
  desenhar(v, m: MundoTanque, [valvula], luz) {
    const { c } = v;
    galpao(v, 'ÁGUA', 320);
    torre(v, 178, luz);

    const q = { x: 0, largura: 190, topo: -232, fundo: -42 };
    const bicoX = -52;
    tubo(c, v.x0, -268, bicoX + 8, -268);
    tubo(c, bicoX, -276, bicoX, -246);
    flange(c, bicoX, -246, false);

    // Válvula borboleta com atuador
    const vx = -128;
    flange(c, vx - 16, -268, true);
    flange(c, vx + 16, -268, true);
    ret(c, COR.maquina, vx - 13, -280, 26, 24, 3);
    ret(c, COR.maquinaClara, vx - 13, -280, 7, 24, 3);
    ret(c, COR.aco, vx - 4, -294, 8, 14);
    ret(c, COR.laranja, vx - 20, -312, 40, 19, 4);
    ret(c, COR.laranjaClaro, vx - 20, -312, 40, 5, 4);
    c.save();
    c.translate(vx, -268);
    c.rotate((m.abertura * Math.PI) / 2);
    ret(c, '#f7f5ec', -2.5, -9, 5, 18, 2);
    c.restore();

    // Saída para a fábrica
    tubo(c, 60, -42, 60, -22, 14);
    tubo(c, 53, -22, v.x1, -22, 14);
    flange(c, 92, -22, true, 14);

    tanqueEmCorte(v, {
      ...q,
      volume: m.volume,
      jato: { x: bicoX, y: -243, forca: m.abertura },
      derramando: m.derramado > 0.002,
      faixa: [TANQUE.faixa, 0.98],
      boias: [{ nivel: TANQUE.boia, nome: 'boia_alta', molhada: m.boiaAlta, lado: 1 }],
    });

    plaqueta(v, 'valvula', valvula, vx + 76, -303, vx + 20, -303);
    plaqueta(v, 'boia_alta', m.boiaAlta, 150, -240, 96, -42 - 190 * TANQUE.boia);
  },
};

const bomba: Cena = {
  foco: { x0: -225, x1: 205, y0: -322, y1: 46 },
  desenhar(v, m: MundoBomba, [ligada], luz) {
    const { c, t } = v;
    galpao(v, 'BOMBAS', 330);
    torre(v, -288, luz);

    // Poço, no piso
    ret(c, COR.pisoEscuro, v.x0, 5, -196 - v.x0, 22);
    ret(c, COR.tinta, v.x0, 7, -200 - v.x0, 40);
    ret(c, COR.agua, v.x0, 20, -200 - v.x0, 40);
    ret(c, COR.aguaClara, v.x0, 20 + Math.sin(t * 2), -200 - v.x0, 3);

    // Recalque: da bomba ao topo do tanque
    tubo(c, -205, -30, -205, 30);
    tubo(c, -213, -30, -150, -30);
    tubo(c, -150, -268, -150, -40);
    tubo(c, -158, -268, 18, -268);
    tubo(c, 10, -276, 10, -246);
    flange(c, 10, -246, false);
    flange(c, -150, -90, false);
    flange(c, -60, -268, true);

    tubo(c, 130, -42, 130, -22, 14);
    tubo(c, 123, -22, v.x1, -22, 14);

    // Conjunto motobomba: voluta, acoplamento e motor
    ret(c, COR.acoEscuro, -186, -10, 138, 10);
    ret(c, COR.aco, -186, -10, 138, 4);
    disco(c, COR.maquinaEscura, -150, -30, 25);
    disco(c, COR.maquina, -152, -32, 23);
    disco(c, COR.maquinaEscura, -152, -32, 12);
    c.save();
    c.translate(-152, -32);
    c.rotate(m.angulo);
    for (let i = 0; i < 3; i++) {
      c.rotate((Math.PI * 2) / 3);
      ret(c, COR.laranja, -2.5, -11, 5, 11, 2);
    }
    c.restore();
    ret(c, COR.aco, -127, -35, 12, 7);
    ret(c, Math.sin(m.angulo) > 0 ? COR.laranja : COR.laranjaEscuro, -123, -40, 7, 17);
    const quente = Math.min(1, m.calor);
    const tinta = `rgb(${Math.round(50 + quente * 168)}, ${Math.round(104 - quente * 46)}, ${Math.round(168 - quente * 130)})`;
    ret(c, tinta, -114, -54, 62, 44, 6);
    for (let i = 0; i < 6; i++) ret(c, '#00000026', -106 + i * 9, -52, 3, 40);
    ret(c, '#ffffff30', -110, -52, 54, 4, 2);
    ret(c, COR.tinta, -96, -64, 26, 11, 2);
    if (m.calor > 0.7) {
      const forca = (m.calor - 0.7) / 0.3;
      for (let i = 0; i < 8; i++) {
        const f = (t * 0.6 + i / 8) % 1;
        c.globalAlpha = (1 - f) * 0.5 * Math.min(1, forca);
        disco(c, '#4b4f4e', -84 + Math.sin(i * 5 + t) * 10 * (1 + f), -62 - f * 90, 5 + f * 15);
      }
      c.globalAlpha = 1;
    }

    plaqueta(v, 'bomba', ligada, -106, -136, -84, -58);

    // Termômetro do motor
    ret(c, COR.tinta, -136, -110, 92, 26, 4);
    letra(c, 'calor do motor', -90, -103, 9.5, '#f4f1e6', 'center', 600);
    ret(c, '#3b4441', -130, -95, 80, 6, 3);
    ret(c, quente > 0.7 ? COR.vermelho : quente > 0.4 ? COR.ambar : COR.verde, -130, -95, Math.max(4, 80 * quente), 6, 3);

    const h = 190;
    tanqueEmCorte(v, {
      x: 70,
      largura: 170,
      topo: -232,
      fundo: -42,
      volume: m.volume,
      jato: { x: 10, y: -243, forca: m.giro },
      derramando: m.derramado > 0.002,
      faixa: [BOMBA.baixa, BOMBA.alta],
      boias: [
        { nivel: BOMBA.alta, nome: 'boia_alta', molhada: m.boiaAlta, lado: 1 },
        { nivel: BOMBA.baixa, nome: 'boia_baixa', molhada: m.boiaBaixa, lado: 1 },
      ],
    });
    plaqueta(v, 'boia_alta', m.boiaAlta, 190, -232, 156, -42 - h * BOMBA.alta);
    plaqueta(v, 'boia_baixa', m.boiaBaixa, 190, -122, 156, -42 - h * BOMBA.baixa);
  },
};

const ESCALA = 340;

function garrafa(v: Vista, x: number, base: number, volume: number) {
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

const envase: Cena = {
  foco: { x0: -215, x1: 215, y0: -322, y1: 46 },
  desenhar(v, m: MundoEnvase, [esteira, bico], luz) {
    const { c, t } = v;
    galpao(v);
    torre(v, 200, luz);
    const correia = -74;

    // Estrutura da esteira
    for (let x = Math.floor(v.x0 / 150) * 150 + 60; x < v.x1; x += 150) {
      ret(c, COR.acoEscuro, x, correia + 20, 10, -correia - 20);
      ret(c, COR.acoClaro, x, correia + 20, 3, -correia - 20);
      ret(c, COR.tinta, x - 5, -5, 20, 5);
    }
    ret(c, COR.acoEscuro, v.x0, -34, v.x1 - v.x0, 5);
    ret(c, COR.tinta, v.x0, correia, v.x1 - v.x0, 7);
    const passo = 26;
    const fase = (m.andado * ESCALA) % passo;
    for (let x = Math.floor(v.x0 / passo) * passo + fase; x < v.x1; x += passo) ret(c, '#4b5552', x, correia, 3, 7);
    ret(c, COR.maquina, v.x0, correia + 7, v.x1 - v.x0, 17);
    ret(c, COR.maquinaClara, v.x0, correia + 7, v.x1 - v.x0, 3);
    for (let x = Math.floor(v.x0 / 50) * 50 + 25; x < v.x1; x += 50) {
      disco(c, COR.maquinaEscura, x, correia + 16, 6);
      const a = (m.andado * ESCALA) / 6;
      risco(c, COR.laranja, 2.5, [x - Math.cos(a) * 5, correia + 16 - Math.sin(a) * 5, x + Math.cos(a) * 5, correia + 16 + Math.sin(a) * 5]);
    }

    // Coluna da enchedora
    ret(c, COR.maquinaEscura, -66, -322, 132, 92, 6);
    ret(c, COR.maquina, -66, -322, 118, 88, 6);
    ret(c, COR.maquinaClara, -60, -316, 8, 76, 3);
    ret(c, COR.fundoTanque, -38, -310, 76, 58, 4);
    ret(c, COR.refri, -38, -292 + Math.sin(t * 1.4), 76, 40, 4);
    ret(c, COR.refriClaro, -38, -292 + Math.sin(t * 1.4), 76, 4);
    ret(c, '#ffffff40', -30, -308, 5, 52);
    ret(c, COR.aco, -9, -232, 18, 26);
    ret(c, COR.acoClaro, -9, -232, 5, 26);
    ret(c, COR.laranja, -17, -216, 34, 11, 3);
    forma(c, COR.acoEscuro, [-9, -205, 9, -205, 5, -190, -5, -190]);

    if (m.bico > 0.02) {
      const g = m.garrafas.find((x) => Math.abs(x.x) <= ENVASE.boca);
      const ate = g ? correia - Math.min(96, g.volume * 74) : correia;
      const l = 8 * m.bico;
      ret(c, COR.refri, -l / 2, -190, l, ate + 190);
      ret(c, COR.refriClaro, -l / 2, -190, l * 0.35, ate + 190);
      if (!g) for (let i = 0; i < 8; i++) {
        const f = (t * 2.4 + i / 8) % 1;
        disco(c, COR.refriClaro, (i - 3.5) * 13 * f, correia - Math.sin(f * Math.PI) * 18, 2.5);
      }
    }
    for (const g of m.garrafas) garrafa(v, g.x * ESCALA, correia, g.volume);

    if (m.derramado > 0.01) {
      const p = Math.min(1, m.derramado / 0.12);
      ret(c, COR.refri, -70 * p - 10, correia - 2, 140 * p + 20, 4, 2);
      for (const x of [-50 * p, 8, 44 * p]) ret(c, COR.refri, x, correia, 5, 70 * p, 2);
      disco(c, COR.refri, 0, 10, 96 * p, 7 * p);
    }

    // Sensor fotoelétrico e feixe
    const sx = ENVASE.sensor * ESCALA;
    ret(c, COR.acoEscuro, sx + 30, correia - 44, 5, 50);
    ret(c, COR.tinta, sx + 22, correia - 54, 20, 15, 3);
    disco(c, m.sensor ? COR.verde : COR.vermelho, sx + 26, correia - 47, 3);
    risco(c, m.sensor ? '#22b35ecc' : '#d63a2c88', 2, [sx + 22, correia - 47, sx - 19, correia - 47]);

    plaqueta(v, 'bico', bico, -120, -211, -18, -211);
    plaqueta(v, 'garrafa', m.sensor, 128, -196, sx + 40, correia - 50);
    plaqueta(v, 'esteira', esteira, -130, -22, -90, correia + 16);
  },
};

export const CENAS: Record<string, Cena> = { tanque, bomba, envase };
