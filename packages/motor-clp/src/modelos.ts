// Programas prontos de Texto Estruturado para começar (aparecem no menu "Modelos" do editor do CLP).

export interface ModeloST {
  id: string;
  nome: string;
  descricao: string;
  codigo: string;
}

export const PROGRAMA_VAZIO = `PROGRAM Principal
VAR
  (* declare aqui as variáveis, ex.: *)
  (* motor AT %QX0.0 : BOOL; *)
END_VAR

(* I0..I15 são as entradas e Q0..Q15 as saídas do CLP;
   AI0.. (ou %IW0..) as entradas analógicas 0–10 V, INT de 0 a 27648 *)

END_PROGRAM
`;

export const MODELOS_ST: ModeloST[] = [
  {
    id: 'partida-parada',
    nome: 'Partida e parada com selo',
    descricao: 'Botão liga (I0) e desliga (I1) com retenção do motor (Q0)',
    codigo: `(* Partida e parada de motor com selo (retenção).
   I0 = botão LIGA, I1 = botão DESLIGA, Q0 = contator do motor.
   Os botões da simulação são normalmente abertos (NA): apertado = TRUE.
   Num painel real o DESLIGA costuma ser NF — aí troque "NOT desliga" por "desliga". *)
PROGRAM PartidaParada
VAR
  liga AT %IX0.0 : BOOL;
  desliga AT %IX0.1 : BOOL;
  motor AT %QX0.0 : BOOL;
END_VAR

(* O próprio motor "segura" a partida (selo); o desliga tem prioridade. *)
motor := (liga OR motor) AND NOT desliga;

END_PROGRAM
`,
  },
  {
    id: 'esteira-temporizada',
    nome: 'Temporizador na esteira',
    descricao: 'Para a esteira (Q0) por 3 s quando a peça chega no sensor (I0)',
    codigo: `(* Esteira com parada temporizada.
   I0 = sensor de peça, Q0 = motor da esteira.
   Quando a peça chega no sensor, a esteira anda mais 0,5 s (para a peça
   ficar no ponto certo), para por 3 s e volta a andar sozinha. *)
PROGRAM EsteiraTemporizada
VAR
  sensor AT %IX0.0 : BOOL;
  esteira AT %QX0.0 : BOOL;
  atraso : TON;   (* espera a peça chegar no ponto *)
  parada : TP;    (* tempo com a esteira parada *)
END_VAR

atraso(IN := sensor, PT := T#500ms);
parada(IN := atraso.Q, PT := T#3s);
esteira := NOT parada.Q;

END_PROGRAM
`,
  },
  {
    id: 'contador-pecas',
    nome: 'Contador de peças',
    descricao: 'Conta peças no sensor (I0); a cada 10 para a esteira e acende a lâmpada',
    codigo: `(* Contador de lote.
   I0 = sensor de peça, I1 = botão de reset,
   Q0 = motor da esteira, Q1 = lâmpada "lote pronto".
   A cada 10 peças a esteira para e a lâmpada acende, até apertar o reset. *)
PROGRAM ContadorPecas
VAR
  sensor AT %IX0.0 : BOOL;
  reset AT %IX0.1 : BOOL;
  esteira AT %QX0.0 : BOOL;
  lote_pronto AT %QX0.1 : BOOL;
  contador : CTU;
  pecas : INT;
  tamanho_lote : INT := 10;
END_VAR

contador(CU := sensor, R := reset, PV := tamanho_lote);
pecas := contador.CV;
lote_pronto := contador.Q;
esteira := NOT contador.Q;

END_PROGRAM
`,
  },
  {
    id: 'separador',
    nome: 'Separador com sensor e cilindro',
    descricao: 'Sensor (I0) vê a peça, o cilindro (Q1) empurra depois de um atraso',
    codigo: `(* Separador simples.
   I0 = sensor de peça, Q0 = esteira, Q1 = cilindro (avança enquanto ligado).
   Quando a peça passa pelo sensor, espera ela chegar na frente do cilindro
   e dá um empurrão. Ajuste os tempos conforme a distância e a velocidade. *)
PROGRAM Separador
VAR
  sensor AT %IX0.0 : BOOL;
  esteira AT %QX0.0 : BOOL;
  cilindro AT %QX0.1 : BOOL;
  chegou : R_TRIG;   (* borda: peça nova no sensor *)
  espera : TON;      (* sensor -> frente do cilindro *)
  empurra : TP;      (* tempo com o cilindro avançado *)
  aguardando : BOOL;
  desviadas : INT;
END_VAR

esteira := TRUE;

chegou(CLK := sensor);
IF chegou.Q THEN
  aguardando := TRUE;
END_IF;

espera(IN := aguardando, PT := T#600ms);
IF espera.Q THEN
  aguardando := FALSE;
  desviadas := desviadas + 1;
END_IF;

empurra(IN := espera.Q, PT := T#800ms);
cilindro := empurra.Q;

END_PROGRAM
`,
  },
  {
    id: 'separador-altura',
    nome: 'Separador por altura',
    descricao: 'Dois sensores (I0 baixo, I1 alto): só as peças altas são empurradas (Q1)',
    codigo: `(* Separador por altura.
   I0 = sensor baixo (vê todas as peças), I1 = sensor alto (só vê as altas),
   os dois na mesma posição da esteira, um em cima do outro.
   Q0 = esteira, Q1 = cilindro que tira as peças altas da linha. *)
PROGRAM SeparadorAltura
VAR
  sensor_baixo AT %IX0.0 : BOOL;
  sensor_alto AT %IX0.1 : BOOL;
  esteira AT %QX0.0 : BOOL;
  cilindro AT %QX0.1 : BOOL;
  saiu : F_TRIG;     (* a peça acabou de passar pelo sensor *)
  espera : TON;
  empurra : TP;
  alta : BOOL;       (* a peça que está passando é alta? *)
  aguardando : BOOL;
  total : INT;
  desviadas : INT;
END_VAR

esteira := TRUE;

IF sensor_baixo AND sensor_alto THEN
  alta := TRUE;
END_IF;

saiu(CLK := sensor_baixo);
IF saiu.Q THEN
  total := total + 1;
  aguardando := alta;
  alta := FALSE;
END_IF;

espera(IN := aguardando, PT := T#400ms);
IF espera.Q THEN
  aguardando := FALSE;
  desviadas := desviadas + 1;
END_IF;

empurra(IN := espera.Q, PT := T#800ms);
cilindro := empurra.Q;

END_PROGRAM
`,
  },
  {
    id: 'semaforo',
    nome: 'Sequência com CASE (semáforo)',
    descricao: 'Máquina de estados com CASE e temporizador: Q0 verde, Q1 amarelo, Q2 vermelho',
    codigo: `(* Sequência de estados com CASE.
   Q0 = verde, Q1 = amarelo, Q2 = vermelho. I0 liga o ciclo. *)
PROGRAM Semaforo
VAR
  ligado AT %IX0.0 : BOOL;
  verde AT %QX0.0 : BOOL;
  amarelo AT %QX0.1 : BOOL;
  vermelho AT %QX0.2 : BOOL;
  passo : INT := 0;
  tempo : TON;
END_VAR

IF NOT ligado THEN
  passo := 0;
END_IF;

CASE passo OF
  0: (* parado: amarelo piscando seria o próximo passo *)
    IF ligado THEN passo := 1; END_IF;
  1: tempo(IN := TRUE, PT := T#4s);
     IF tempo.Q THEN tempo(IN := FALSE); passo := 2; END_IF;
  2: tempo(IN := TRUE, PT := T#1s);
     IF tempo.Q THEN tempo(IN := FALSE); passo := 3; END_IF;
  3: tempo(IN := TRUE, PT := T#4s);
     IF tempo.Q THEN tempo(IN := FALSE); passo := 1; END_IF;
END_CASE;

verde := passo = 1;
amarelo := passo = 2 OR passo = 0;
vermelho := passo = 3;

END_PROGRAM
`,
  },
];
