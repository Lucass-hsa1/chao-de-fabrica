// Cenas das fases 4 a 10.
import { apertandoLiga, BALANCA, calcado, emergenciaApertada, INTRUSO, LINHA, maoDireita, maoEsquerda, semCaixa, TURNO, vendoCair, type MundoBalanca, type MundoBraco, type MundoCaixa, type MundoEmergencia, type MundoIntruso, type MundoLinha, type MundoPrensa } from 'fabrica';
import type { Cena } from './fases.ts';
import { braco, encaixotamento, ESCALA, esteira, feixe, garrafaEm, poste } from './pecas.ts';
import { COR, disco, forma, galpao, letra, plaqueta, ret, risco, torre, type Ctx } from './pincel.ts';

const MADEIRA = { claro: '#d8b27c', meio: '#bd935a', escuro: '#8d683a' };

function botao(c: Ctx, cor: string, escura: string, x: number, y: number, r: number, fundo: boolean) {
  disco(c, COR.tinta, x, y, r + 3);
  disco(c, escura, x, y, r);
  if (!fundo) {
    disco(c, cor, x, y - 2, r);
    disco(c, '#ffffff38', x - r * 0.3, y - 2 - r * 0.35, r * 0.4, r * 0.28);
  }
}

const serra: Cena = {
  foco: { x0: -215, x1: 215, y0: -322, y1: 46 },
  desenhar(v, m: MundoEmergencia, [ligada], luz) {
    const { c, t } = v;
    galpao(v, 'CORTE', 320);
    torre(v, 190, luz);

    // Serra de bancada
    for (const x of [-14, 140]) {
      ret(c, COR.maquinaEscura, x, -70, 14, 70);
      ret(c, COR.maquina, x, -70, 9, 70);
      ret(c, COR.tinta, x - 4, -5, 22, 5);
    }
    ret(c, COR.acoEscuro, 34, -26, 70, 5);
    ret(c, COR.ar, 40, -62, 58, 36, 6);
    for (let i = 0; i < 5; i++) ret(c, '#00000026', 48 + i * 9, -60, 3, 32);
    ret(c, '#ffffff30', 43, -60, 52, 4, 2);
    c.save();
    c.beginPath();
    c.rect(-20, -220, 200, 138);
    c.clip();
    c.translate(75, -88);
    c.rotate(m.angulo);
    const dentes = 20;
    c.fillStyle = COR.acoEscuro;
    c.beginPath();
    for (let i = 0; i < dentes; i++) {
      const a = (i / dentes) * Math.PI * 2;
      c.lineTo(Math.cos(a) * 57, Math.sin(a) * 57);
      c.lineTo(Math.cos(a + 0.05) * 66, Math.sin(a + 0.05) * 66);
    }
    c.fill();
    disco(c, COR.aco, 0, 0, 54);
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      forma(c, COR.acoClaro, [0, 0, 50, -9, 50, 9]);
      disco(c, COR.fundoTanque, 34, 22, 5);
    }
    disco(c, COR.laranja, 0, 0, 15);
    c.restore();
    // Coifa transparente de proteção
    risco(c, COR.ambar, 5, [2, -84, 4, -130, 32, -158, 75, -166, 118, -158, 146, -130, 148, -84]);
    ret(c, MADEIRA.claro, -62, -98, 74, 14, 1);
    ret(c, MADEIRA.meio, -62, -88, 74, 4);
    ret(c, COR.acoClaro, -28, -84, 182, 6);
    ret(c, COR.acoEscuro, -28, -78, 182, 9);
    if (m.giro > 0.3)
      for (let i = 0; i < 12; i++) {
        const f = (t * 1.8 + i / 12) % 1;
        c.globalAlpha = m.giro * (1 - f);
        disco(c, MADEIRA.claro, 20 - f * 70 - (i % 4) * 5, -98 - Math.sin(f * 2.6) * 26 + (i % 3) * 5, 2.4);
      }
    c.globalAlpha = 1;

    // Botoeira
    poste(c, -140, -70, 0);
    ret(c, COR.painelEscuro, -176, -186, 76, 124, 6);
    ret(c, COR.painel, -178, -188, 72, 122, 6);
    ret(c, COR.painelClaro, -174, -184, 64, 4, 2);
    ret(c, '#f2c61b', -168, -179, 52, 52, 26);
    const apertada = emergenciaApertada(m.t);
    botao(c, COR.vermelho, '#8f2116', -142, -153, apertada ? 17 : 20, apertada);
    const tocando = apertandoLiga(m.t);
    botao(c, COR.verde, '#14733b', -142, -96, 13, tocando);
    letra(c, 'LIGA', -142, -75, 10, COR.tinta, 'center', 800);

    // Fio do contato NF, da botoeira até o motor
    const rompido = m.t >= TURNO.rompe;
    c.strokeStyle = rompido ? '#8f2116' : COR.vermelho;
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(-104, -140);
    if (rompido) {
      c.quadraticCurveTo(-84, -136, -80, -62);
      c.moveTo(38, -46);
      c.quadraticCurveTo(-10, -44, -40, -12);
    } else c.bezierCurveTo(-70, -128, -90, -30, 40, -44);
    c.stroke();
    if (rompido)
      for (let i = 0; i < 6; i++) {
        const f = (t * 2.6 + i / 6) % 1;
        const a = i * 2.2;
        disco(c, '#ffe9a0', -80 + Math.cos(a) * 24 * f, -60 + Math.sin(a) * 18 * f + f * f * 16, 2.6 * (1 - f));
      }

    if (tocando) braco(v, -142, -96, -190);
    if (apertada) braco(v, -142, -153, -200);

    plaqueta(v, 'serra', ligada, 60, -206, 75, -150);
    plaqueta(v, 'emergencia', !apertada && !rompido, -110, -232, -142, -172);
    plaqueta(v, 'liga', tocando, -62, -20, -126, -92);
  },
};

const caixa: Cena = {
  foco: { x0: -230, x1: 200, y0: -300, y1: 46 },
  desenhar(v, m: MundoCaixa, [motor, troca], luz) {
    const { c } = v;
    galpao(v);
    torre(v, 182, luz);
    const topo = -158;
    poste(c, 66, -124, -32);
    esteira(v, topo, m.correia.andado * ESCALA, v.x0, -10);
    encaixotamento(v, m.encaixe, 0, topo, 6, ESCALA);
    for (const g of m.garrafas) garrafaEm(v, g * ESCALA - 12, topo, 1, true, 0.55);
    const viu = vendoCair(m.encaixe);
    feixe(c, 56, -112, -30, viu);
    const falta = semCaixa(m.encaixe);
    ret(c, COR.tinta, 58, -66, 18, 14, 3);
    disco(c, falta ? COR.vermelho : COR.verde, 63, -59, 3);

    const { n } = m.encaixe.caixas.find((x) => Math.abs(x.x) < 0.1) ?? { n: 0 };
    ret(c, COR.tinta, 20, -262, 96, 54, 4);
    letra(c, 'na caixa', 68, -250, 11, '#f4f1e6', 'center', 600);
    letra(c, `${n} de 6`, 68, -228, 24, n > 6 ? '#ff8d80' : '#f4f1e6', 'center', 800);

    plaqueta(v, 'esteira', motor, -130, -118, -110, topo + 16);
    plaqueta(v, 'caiu', viu, 126, -150, 70, -112);
    plaqueta(v, 'sem_caixa', falta, 140, 18, 70, -54);
    plaqueta(v, 'troca', troca, 28, 18, 0, -16);
  },
};

const intruso: Cena = {
  foco: { x0: -215, x1: 215, y0: -300, y1: 62 },
  desenhar(v, m: MundoIntruso, [valvula], luz) {
    const { c } = v;
    galpao(v);
    torre(v, 196, luz);
    const base = -84;

    // Pistão na diagonal: empurra de trás para a frente
    const eixo = { x: 0, y: base - 46 };
    const ponta = 46 * (1 - m.pistao) + 4;
    poste(c, 92, base - 118, 0);
    c.save();
    c.translate(eixo.x, eixo.y);
    c.rotate(-Math.PI / 4);
    ret(c, COR.acoClaro, ponta + 8, -4, 70, 8);
    ret(c, COR.ar, 74, -14, 78, 28, 4);
    ret(c, '#5b8bc4', 74, -14, 78, 6, 4);
    ret(c, COR.acoEscuro, 70, -16, 8, 32, 2);
    ret(c, COR.acoEscuro, 148, -16, 8, 32, 2);
    ret(c, COR.laranjaEscuro, ponta, -20, 12, 42, 3);
    ret(c, COR.laranja, ponta, -22, 8, 42, 3);
    c.restore();
    risco(c, COR.ar, 5, [96, base - 148, 96, -190]);

    esteira(v, base, m.correia.andado * ESCALA);

    // Poste dos dois sensores, atrás das garrafas
    poste(c, -66, base - 116, base);
    const tampa = m.garrafas.some((g) => g.tampa && Math.abs(g.x - INTRUSO.tampa) <= INTRUSO.feixeTampa);
    const garrafa = m.garrafas.some((g) => Math.abs(g.x) <= 0.06);
    ret(c, COR.acoEscuro, -66, base - 104, 18, 5);
    ret(c, COR.acoEscuro, -66, base - 34, 18, 5);

    for (const g of m.garrafas) {
      const tombou = m.falha === 'tombou' && Math.abs(g.x + 0.075) < 0.02;
      garrafaEm(v, g.x * ESCALA, base, 1, g.tampa, 1, tombou ? -Math.min(1.45, 0.25 + (v.t - m.t) * 5) : 0);
    }
    feixe(c, -30, base - 101, INTRUSO.tampa * ESCALA, tampa);
    feixe(c, -30, base - 31, -18, garrafa);

    // Caçamba do refugo, na frente da esteira
    const cx = -30;
    forma(c, COR.maquinaEscura, [cx - 56, -8, cx + 56, -8, cx + 46, 16, cx - 46, 16]);
    for (const g of m.fora) {
      const f = g.t / 0.7;
      garrafaEm(v, g.x * ESCALA + (cx - g.x * ESCALA) * f, base + 110 * f * f - 14 * Math.sin(f * 3), 1, g.tampa, 1 - f * 0.15, -f * 1.5);
    }
    forma(c, COR.maquina, [cx - 58, 2, cx + 58, 2, cx + 46, 52, cx - 46, 52]);
    ret(c, COR.maquinaClara, cx - 60, -2, 120, 7, 2);
    letra(c, 'REFUGO', cx, 28, 17, '#f4f1e6', 'center', 800);

    plaqueta(v, 'tampa', tampa, -140, base - 138, -42, base - 104);
    plaqueta(v, 'garrafa', garrafa, -150, base - 60, -46, base - 30);
    plaqueta(v, 'pistao', valvula, 20, -264, 78, base - 130);
    plaqueta(v, 'avancado', m.pistao >= 1, 130, -104, 62, base - 96);
  },
};

const GRAO = { claro: '#c98f45', escuro: '#a06c2c' };

const balanca: Cena = {
  foco: { x0: -215, x1: 215, y0: -330, y1: 46 },
  desenhar(v, m: MundoBalanca, [grossa, fina], luz) {
    const { c, t } = v;
    galpao(v, 'RAÇÃO', 340);
    torre(v, 190, luz);

    // Silo em corte, com as duas comportas
    ret(c, COR.acoEscuro, -88, v.y0, 176, -262 - v.y0);
    ret(c, GRAO.claro, -80, v.y0, 160, -262 - v.y0);
    forma(c, COR.acoEscuro, [-88, -264, 88, -264, 36, -218, -36, -218]);
    forma(c, GRAO.claro, [-78, -264, 78, -264, 30, -222, -30, -222]);
    for (let i = 0; i < 26; i++) disco(c, GRAO.escuro, -62 + ((i * 47) % 124), -312 + ((i * 31) % 62), 1.8);
    ret(c, COR.aco, -34, -222, 42, 20);
    ret(c, COR.aco, 14, -222, 20, 20);
    ret(c, GRAO.claro, -29, -222, 32, 20);
    ret(c, GRAO.claro, 19, -222, 10, 20);
    ret(c, COR.laranja, -38 - m.grossa * 36, -203, 46, 8, 2);
    ret(c, COR.laranja, 13 + m.fina * 18, -203, 24, 8, 2);

    // Roletes e plataforma da balança
    ret(c, COR.acoEscuro, v.x0, -30, v.x1 - v.x0, 8);
    for (let x = Math.floor(v.x0 / 24) * 24; x < v.x1; x += 24) disco(c, COR.aco, x, -33, 7);
    for (let x = Math.floor(v.x0 / 140) * 140 + 40; x < v.x1; x += 140) ret(c, COR.acoEscuro, x, -26, 9, 26);
    ret(c, COR.maquinaEscura, -64, -24, 128, 24, 4);
    ret(c, COR.maquina, -64, -24, 128, 8, 4);
    ret(c, COR.acoClaro, -60, -38, 120, 9, 2);

    const saco = (x: number, kg: number) => {
      const f = Math.min(1.12, kg / BALANCA.alvo);
      const b = -38;
      const barriga = 40 + f * 14;
      c.fillStyle = '#cdb083';
      c.beginPath();
      c.moveTo(x - 38, b);
      c.quadraticCurveTo(x - barriga - 4, b - 46, x - 36, b - 106);
      c.lineTo(x + 36, b - 106);
      c.quadraticCurveTo(x + barriga + 4, b - 46, x + 38, b);
      c.fill();
      const nivel = f * 92;
      if (kg > 0.2) {
        c.save();
        c.clip();
        ret(c, '#b8935c', x - 64, b - nivel, 128, nivel);
        c.restore();
      }
      ret(c, '#ab8a58', x - 38, b - 108, 76, 6, 2);
      letra(c, '40 kg', x, b - 48, 20, COR.maquinaEscura, 'center', 800);
      if (kg > BALANCA.alvo + BALANCA.margem) {
        disco(c, GRAO.claro, x, b - 106, 34, 14);
        for (let i = 0; i < 10; i++) disco(c, GRAO.claro, x + (i - 4.5) * 17, b + 2 - (i % 3) * 3, 4);
      }
    };
    if (m.troca > BALANCA.troca / 2) saco(((BALANCA.troca - m.troca) / (BALANCA.troca / 2)) * 420, BALANCA.alvo);
    else saco(-(m.troca / (BALANCA.troca / 2)) * 420, m.peso);

    // O que está no ar continua caindo depois que a comporta fecha
    if (m.noAr > 0.02) {
      const cheio = Math.min(1, m.noAr / (BALANCA.grossa * BALANCA.queda));
      const ate = m.troca > 0 ? -42 : -38 - Math.min(1.1, m.peso / BALANCA.alvo) * 92;
      const fechada = m.grossa === 0 && m.fina === 0;
      const de = fechada ? -195 + (ate + 195) * (1 - cheio) : -195;
      const larg = 4 + 22 * cheio;
      const x = m.grossa > 0 || cheio > 0.25 ? -13 : 24;
      ret(c, GRAO.claro, x - larg / 2, de, larg, ate - de);
      for (let i = 0; i < 8; i++) disco(c, GRAO.escuro, x + (((i * 7) % 10) / 10 - 0.5) * larg, de + (((t * 2.4 + i / 8) % 1) * (ate - de)), 1.6);
    }
    if (m.derramado > 0.05) {
      disco(c, GRAO.escuro, -8, -36, 62 * Math.min(1, m.derramado), 13 * Math.min(1, m.derramado));
      disco(c, GRAO.claro, -10, -39, 54 * Math.min(1, m.derramado), 11 * Math.min(1, m.derramado));
    }

    // Mostrador
    poste(c, 122, -108, 0);
    ret(c, COR.tinta, 76, -164, 92, 56, 5);
    ret(c, '#20352b', 82, -158, 80, 34, 2);
    letra(c, (m.troca > 0 ? 0 : m.peso).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), 122, -140, 24, '#7dffac', 'center', 700);
    letra(c, 'kg', 122, -116, 11, '#f4f1e6', 'center', 700);

    plaqueta(v, 'grossa', grossa, -148, -232, -42, -200);
    plaqueta(v, 'fina', fina, 108, -232, 34, -200);
    plaqueta(v, 'saco', m.troca === 0, -150, -62, -62, -34);
  },
};

const prensa: Cena = {
  foco: { x0: -215, x1: 215, y0: -322, y1: 46 },
  desenhar(v, m: MundoPrensa, [ligada], luz) {
    const { c } = v;
    galpao(v, 'PRENSA', 340);
    torre(v, 196, luz);
    const x = 70;

    // Corpo
    ret(c, COR.maquinaEscura, x - 92, -300, 190, 300, 6);
    ret(c, COR.maquina, x - 92, -300, 178, 300, 6);
    ret(c, COR.maquinaClara, x - 86, -294, 8, 286, 3);
    ret(c, '#2a332f', x - 62, -216, 120, 152);
    ret(c, '#3a4642', x - 62, -216, 120, 8);
    letra(c, '30 t', x, -284, 17, '#cfe0d8', 'center', 800);

    // Cilindro e martelo
    const desce = m.curso * 62;
    ret(c, COR.ar, x - 26, -268, 52, 54, 4);
    ret(c, '#5b8bc4', x - 22, -264, 7, 46, 3);
    ret(c, COR.acoClaro, x - 9, -216, 18, 20 + desce);
    ret(c, COR.laranjaEscuro, x - 46, -198 + desce, 92, 30, 3);
    ret(c, COR.laranja, x - 46, -198 + desce, 92, 23, 3);
    ret(c, COR.acoEscuro, x - 24, -168 + desce, 48, 15);

    // Mesa, matriz e a chapa: lisa antes da batida, estampada depois
    ret(c, COR.aco, x - 62, -72, 120, 10);
    ret(c, COR.acoEscuro, x - 40, -86, 80, 14);
    ret(c, '#2a332f', x - 24, -86, 48, 6);
    if (m.bateu) forma(c, COR.acoClaro, [x - 38, -91, x - 24, -91, x - 21, -82, x + 21, -82, x + 24, -91, x + 38, -91, x + 38, -87, x + 26, -87, x + 23, -78, x - 23, -78, x - 26, -87, x - 38, -87]);
    else ret(c, COR.acoClaro, x - 38, -91, 76, 5);
    for (let i = 0; i < 6; i++) forma(c, i % 2 ? COR.tinta : '#f2c61b', [x - 62 + i * 20, -62, x - 42 + i * 20, -62, x - 46 + i * 20, -52, x - 66 + i * 20, -52]);

    // Mesa de comando
    const esq = maoEsquerda(m.t);
    const dir = maoDireita(m.t);
    ret(c, COR.painelEscuro, -164, -62, 70, 62);
    forma(c, COR.painel, [-200, -104, -58, -104, -50, -60, -208, -60]);
    ret(c, COR.painelClaro, -200, -104, 142, 4);
    botao(c, COR.verde, '#14733b', -178, -82, 14, esq);
    botao(c, COR.verde, '#14733b', -80, -82, 14, dir);
    ret(c, COR.tinta, -140, -90, 22, 14, 2);
    if (calcado(m.t)) {
      ret(c, MADEIRA.escuro, -190, -118, 26, 42, 2);
      ret(c, MADEIRA.claro, -190, -118, 20, 42, 2);
      ret(c, '#e9e4d2', -196, -104, 38, 9);
      letra(c, 'calço', -177, -128, 13, COR.tinta, 'center', 800);
    } else if (esq) braco(v, -178, -82, -206);
    if (dir) braco(v, -80, -82, -56);

    plaqueta(v, 'mao_esq', esq, -164, -190, -178, -100);
    plaqueta(v, 'mao_dir', dir, -82, -156, -80, -100);
    plaqueta(v, 'prensa', ligada, -70, -246, x - 26, -240);
  },
};

const bracoCena: Cena = {
  foco: { x0: -220, x1: 220, y0: -322, y1: 46 },
  desenhar(v, m: MundoBraco, [desce, garra, avanca], luz) {
    const { c, t } = v;
    galpao(v);
    torre(v, 262, luz);
    const mesa = -112;
    const palete = 92;
    const chao = -62;

    // Pórtico
    for (const x of [-196, 190]) {
      ret(c, COR.maquinaEscura, x - 8, -262, 18, 262);
      ret(c, COR.maquina, x - 8, -262, 12, 262);
      ret(c, COR.tinta, x - 14, -5, 30, 5);
    }
    ret(c, COR.maquinaEscura, -208, -270, 414, 22, 3);
    ret(c, COR.maquina, -208, -270, 414, 15, 3);
    ret(c, COR.acoClaro, -188, -252, 374, 5);

    // Mesa de chegada e palete
    ret(c, COR.acoEscuro, mesa - 8, chao + 6, 14, -chao - 6);
    ret(c, COR.aco, v.x0, chao, mesa + 40 - v.x0, 8);
    ret(c, COR.acoClaro, v.x0, chao, mesa + 40 - v.x0, 3);
    ret(c, MADEIRA.claro, palete - 34, chao, 160, 7);
    for (const x of [palete - 34, palete + 34, palete + 106]) ret(c, MADEIRA.escuro, x, chao + 7, 20, 10);
    ret(c, MADEIRA.meio, palete - 34, chao + 17, 160, 6);
    ret(c, COR.acoEscuro, palete - 20, chao + 23, 132, 6);
    for (const x of [palete - 10, palete + 92]) ret(c, COR.acoEscuro, x, chao + 29, 9, -chao - 29);

    const peca = (x: number, base: number, giro = 0) => {
      c.save();
      c.translate(x, base);
      c.rotate(giro);
      ret(c, COR.acoEscuro, -19, -30, 38, 30, 3);
      ret(c, COR.acoClaro, -19, -30, 32, 30, 3);
      disco(c, COR.fundoTanque, -3, -15, 8);
      disco(c, COR.aco, -3, -15, 4);
      c.restore();
    };

    const x = mesa + (palete - mesa) * m.x;
    const punho = -168 + m.y * 72;
    const anda = m.peca === 'vindo' ? Math.max(0, Math.min(1, (0.5 - m.relogio) / 0.4)) : 1;
    for (let i = 0; i < m.feitas; i++) peca(palete + (m.feitas - 1 - i) * 41 + 41 * anda, chao);
    if (m.peca === 'mesa') peca(mesa, chao);
    if (m.peca === 'vindo') peca(mesa - (m.relogio / 0.8) * 140, chao);
    if (m.peca === 'garra') peca(x, punho + 34);
    if (m.peca === 'caindo') {
      const f = Math.max(0, t - m.t);
      const pisoDaPeca = x < mesa + 40 || x > palete - 34 ? chao : 0;
      const y = Math.min(pisoDaPeca, punho + 34 + 700 * f * f);
      peca(x, y, y < pisoDaPeca ? f * 1.2 : 0.12);
    }

    // Carro, cilindro vertical e garra
    ret(c, COR.laranjaEscuro, x - 32, -276, 64, 36, 4);
    ret(c, COR.laranja, x - 32, -276, 58, 30, 4);
    ret(c, COR.ar, x - 13, -242, 26, 58, 3);
    ret(c, '#5b8bc4', x - 10, -240, 5, 54, 2);
    ret(c, COR.acoClaro, x - 5, -184, 10, punho + 184);
    ret(c, COR.maquinaEscura, x - 22, punho - 8, 44, 13, 3);
    const abre = 30 - m.garra * 10;
    for (const l of [-1, 1]) {
      ret(c, COR.laranja, x + l * abre - 4, punho + 4, 8, 28, 2);
      ret(c, COR.laranjaEscuro, l > 0 ? x + abre - 8 : x - abre, punho + 24, 8, 8, 1);
    }
    for (const [y, ok, nome] of [[-236, m.y <= 0, 'em cima'], [-192, m.y >= 1, 'embaixo']] as const) {
      disco(c, COR.tinta, x + 19, y, 5);
      disco(c, ok ? '#3be07f' : '#4c5653', x + 19, y, 3.5);
      letra(c, nome, x + 28, y, 11, COR.tinta, 'left', 700);
    }

    plaqueta(v, 'na_mesa', m.x <= 0, -160, -302, mesa - 40, -262);
    plaqueta(v, 'avanca', avanca, -8, -302, x, -270);
    plaqueta(v, 'no_palete', m.x >= 1, 150, -302, palete + 40, -262);
    plaqueta(v, 'desce', desce, -10, -54, x - 4, punho - 16);
    plaqueta(v, 'garra', garra, -10, -22, x, punho);
    plaqueta(v, 'peca', m.peca === 'mesa', -168, -24, mesa - 22, chao + 5);
  },
};

const linhaInteira: Cena = {
  foco: { x0: -92, x1: 400, y0: -330, y1: 52 },
  desenhar(v, m: MundoLinha, [motor, bico, tampador, troca], luz) {
    const { c, t } = v;
    const S = 230;
    const k = 0.55;
    galpao(v);
    torre(v, 440, luz);
    const topo = -168;
    const ponta = LINHA.queda * S;
    const tx = LINHA.tampador * S;

    // Enchedora e tampador, no mesmo corpo
    ret(c, COR.maquinaEscura, -48, -318, 226, 52, 6);
    ret(c, COR.maquina, -48, -318, 218, 46, 6);
    ret(c, COR.fundoTanque, -34, -312, 68, 34, 4);
    ret(c, COR.refri, -34, -300 + Math.sin(t * 1.4), 68, 22, 4);
    ret(c, COR.aco, -7, -268, 14, 16);
    ret(c, COR.laranja, -13, -260, 26, 9, 3);
    forma(c, COR.acoEscuro, [-7, -251, 7, -251, 4, -240, -4, -240]);
    letra(c, 'TAMPAS', tx, -296, 14, '#cfe0d8', 'center', 800);
    const dy = m.tampador * 20;
    ret(c, COR.ar, tx - 13, -268, 26, 20, 3);
    ret(c, COR.acoClaro, tx - 4, -250, 8, 8 + dy);
    ret(c, COR.laranja, tx - 12, -252 + dy, 24, 12, 3);
    const embaixo = m.garrafas.find((g) => Math.abs(g.x - LINHA.tampador) < 0.1);
    if (!embaixo?.tampa) ret(c, COR.vermelho, tx - 6, -240 + dy, 12, 7, 2);

    if (m.bico > 0.02) {
      const g = m.garrafas.find((y) => Math.abs(y.x) <= LINHA.boca);
      const ate = topo - (g ? Math.min(96, g.volume * 74) * k : 0);
      ret(c, COR.refri, -2.5 * m.bico, -240, 5 * m.bico, ate + 240);
    }

    esteira(v, topo, m.correia.andado * S, v.x0, ponta - 8);
    encaixotamento(v, m.encaixe, ponta, topo, LINHA.capacidade, S);
    for (const g of m.garrafas) garrafaEm(v, g.x * S - 12 * Math.max(0, Math.min(1, (g.x - 1) * 5)), topo, g.volume, g.tampa, k, m.falha === 'bateu' && g === embaixo ? -0.35 : 0);
    if (m.derramado > 0.01) {
      const p = Math.min(1, m.derramado / 0.12);
      ret(c, COR.refri, -40 * p, topo - 2, 80 * p, 4, 2);
      for (const x of [-30 * p, 6, 26 * p]) ret(c, COR.refri, x, topo, 4, 100 * p, 2);
    }

    const viuGarrafa = m.garrafas.some((g) => Math.abs(g.x - LINHA.sensor) <= 0.06);
    poste(c, 50, topo - 30, topo);
    feixe(c, 34, topo - 25, 12, viuGarrafa);
    const viu = vendoCair(m.encaixe);
    poste(c, ponta + 52, -126, -32);
    feixe(c, ponta + 42, -112, ponta - 26, viu);
    const falta = semCaixa(m.encaixe);
    ret(c, COR.tinta, ponta + 44, -66, 18, 14, 3);
    disco(c, falta ? COR.vermelho : COR.verde, ponta + 49, -59, 3);

    plaqueta(v, 'bico', bico, -54, -226, -8, -250);
    plaqueta(v, 'garrafa', viuGarrafa, 4, -122, 40, topo - 22);
    plaqueta(v, 'tampador', tampador, 214, -232, tx + 10, -246);
    plaqueta(v, 'esteira', motor, 130, -122, 150, topo + 16);
    plaqueta(v, 'caiu', viu, 362, -150, ponta + 56, -112);
    plaqueta(v, 'sem_caixa', falta, 356, 16, ponta + 54, -56);
    plaqueta(v, 'troca', troca, 150, 16, 170, -16);
  },
};

export const avancadas: Record<string, Cena> = { emergencia: serra, caixa, intruso, balanca, prensa, braco: bracoCena, linha: linhaInteira };
