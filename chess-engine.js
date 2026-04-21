/**
 * chess-engine.js — Complete Chess Engine with Minimax AI
 * Medieval Royal Chess
 */

const W = 'w', B = 'b';
const PIECE_UNICODE = {
  wK:'♔', wQ:'♕', wR:'♖', wB:'♗', wN:'♘', wP:'♙',
  bK:'♚', bQ:'♛', bR:'♜', bB:'♝', bN:'♞', bP:'♟'
};

// ======================================================
// Piece-square tables (white's perspective, row 0 = rank 8)
// ======================================================
const PST = {
  P: [
    [  0,  0,  0,  0,  0,  0,  0,  0],
    [ 50, 50, 50, 50, 50, 50, 50, 50],
    [ 10, 10, 20, 30, 30, 20, 10, 10],
    [  5,  5, 10, 25, 25, 10,  5,  5],
    [  0,  0,  0, 20, 20,  0,  0,  0],
    [  5, -5,-10,  0,  0,-10, -5,  5],
    [  5, 10, 10,-20,-20, 10, 10,  5],
    [  0,  0,  0,  0,  0,  0,  0,  0]
  ],
  N: [
    [-50,-40,-30,-30,-30,-30,-40,-50],
    [-40,-20,  0,  0,  0,  0,-20,-40],
    [-30,  0, 10, 15, 15, 10,  0,-30],
    [-30,  5, 15, 20, 20, 15,  5,-30],
    [-30,  0, 15, 20, 20, 15,  0,-30],
    [-30,  5, 10, 15, 15, 10,  5,-30],
    [-40,-20,  0,  5,  5,  0,-20,-40],
    [-50,-40,-30,-30,-30,-30,-40,-50]
  ],
  B: [
    [-20,-10,-10,-10,-10,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5, 10, 10,  5,  0,-10],
    [-10,  5,  5, 10, 10,  5,  5,-10],
    [-10,  0, 10, 10, 10, 10,  0,-10],
    [-10, 10, 10, 10, 10, 10, 10,-10],
    [-10,  5,  0,  0,  0,  0,  5,-10],
    [-20,-10,-10,-10,-10,-10,-10,-20]
  ],
  R: [
    [  0,  0,  0,  0,  0,  0,  0,  0],
    [  5, 10, 10, 10, 10, 10, 10,  5],
    [ -5,  0,  0,  0,  0,  0,  0, -5],
    [ -5,  0,  0,  0,  0,  0,  0, -5],
    [ -5,  0,  0,  0,  0,  0,  0, -5],
    [ -5,  0,  0,  0,  0,  0,  0, -5],
    [ -5,  0,  0,  0,  0,  0,  0, -5],
    [  0,  0,  0,  5,  5,  0,  0,  0]
  ],
  Q: [
    [-20,-10,-10, -5, -5,-10,-10,-20],
    [-10,  0,  0,  0,  0,  0,  0,-10],
    [-10,  0,  5,  5,  5,  5,  0,-10],
    [ -5,  0,  5,  5,  5,  5,  0, -5],
    [  0,  0,  5,  5,  5,  5,  0, -5],
    [-10,  5,  5,  5,  5,  5,  0,-10],
    [-10,  0,  5,  0,  0,  0,  0,-10],
    [-20,-10,-10, -5, -5,-10,-10,-20]
  ],
  K: [
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-30,-40,-40,-50,-50,-40,-40,-30],
    [-20,-30,-30,-40,-40,-30,-30,-20],
    [-10,-20,-20,-20,-20,-20,-20,-10],
    [ 20, 20,  0,  0,  0,  0, 20, 20],
    [ 20, 30, 10,  0,  0, 10, 30, 20]
  ]
};

const PIECE_VALUES = { P:100, N:320, B:330, R:500, Q:900, K:20000 };

class ChessEngine {
  constructor() { this.reset(); }

  reset() {
    this.board = Array.from({length:8}, () => Array(8).fill(null));
    this.turn  = W;
    this.castling = { wK:true, wQ:true, bK:true, bQ:true };
    this.enPassant = null;   // {r,c} target square
    this.halfMoves = 0;
    this.fullMoves = 1;
    this.history   = [];     // for undo
    this.moveList  = [];     // for display (SAN-like)
    this.positionHistory = {};  // hash -> count (for threefold repetition)
    this.gameState = 'playing'; // 'playing'|'checkmate'|'stalemate'|'draw'|'repetition'|'insufficient'
    this.winner    = null;
    this._setupBoard();
    this._recordPosition();    // record starting position
  }

  _setupBoard() {
    const back = ['R','N','B','Q','K','B','N','R'];
    for (let c = 0; c < 8; c++) {
      this.board[0][c] = { t: back[c], c: B };
      this.board[1][c] = { t: 'P',     c: B };
      this.board[6][c] = { t: 'P',     c: W };
      this.board[7][c] = { t: back[c], c: W };
    }
  }

  opp(color) { return color === W ? B : W; }

  inB(r,c) { return r>=0 && r<8 && c>=0 && c<8; }

  // ----------------------------------------------------------------
  // Pseudo-legal move generation
  // ----------------------------------------------------------------
  _pseudoMoves(r, c) {
    const p = this.board[r][c];
    if (!p) return [];
    const moves = [], {t, c:color} = p, enemy = this.opp(color);
    const dir = color===W ? -1 : 1;

    if (t==='P') {
      // one forward
      if (this.inB(r+dir,c) && !this.board[r+dir][c])
        moves.push({fr:r,fc:c,tr:r+dir,tc:c});
      // two forward from start
      const startR = color===W ? 6 : 1;
      if (r===startR && !this.board[r+dir][c] && !this.board[r+2*dir][c])
        moves.push({fr:r,fc:c,tr:r+2*dir,tc:c,dp:true});
      // captures
      for (const dc of [-1,1]) {
        const nr=r+dir, nc=c+dc;
        if (!this.inB(nr,nc)) continue;
        if (this.board[nr][nc]?.c===enemy) moves.push({fr:r,fc:c,tr:nr,tc:nc});
        if (this.enPassant?.r===nr && this.enPassant?.c===nc)
          moves.push({fr:r,fc:c,tr:nr,tc:nc,ep:true});
      }
    }

    if (t==='N') {
      for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr=r+dr,nc=c+dc;
        if (this.inB(nr,nc) && this.board[nr][nc]?.c!==color)
          moves.push({fr:r,fc:c,tr:nr,tc:nc});
      }
    }

    if (t==='B'||t==='Q') {
      for (const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        let nr=r+dr,nc=c+dc;
        while(this.inB(nr,nc)) {
          if (this.board[nr][nc]) {
            if (this.board[nr][nc].c===enemy) moves.push({fr:r,fc:c,tr:nr,tc:nc});
            break;
          }
          moves.push({fr:r,fc:c,tr:nr,tc:nc});
          nr+=dr; nc+=dc;
        }
      }
    }

    if (t==='R'||t==='Q') {
      for (const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        let nr=r+dr,nc=c+dc;
        while(this.inB(nr,nc)) {
          if (this.board[nr][nc]) {
            if (this.board[nr][nc].c===enemy) moves.push({fr:r,fc:c,tr:nr,tc:nc});
            break;
          }
          moves.push({fr:r,fc:c,tr:nr,tc:nc});
          nr+=dr; nc+=dc;
        }
      }
    }

    if (t==='K') {
      for (const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
        const nr=r+dr,nc=c+dc;
        if (this.inB(nr,nc) && this.board[nr][nc]?.c!==color)
          moves.push({fr:r,fc:c,tr:nr,tc:nc});
      }
      // Castling
      if (color===W && r===7 && c===4) {
        if (this.castling.wK && !this.board[7][5] && !this.board[7][6])
          moves.push({fr:7,fc:4,tr:7,tc:6,cas:'K'});
        if (this.castling.wQ && !this.board[7][3] && !this.board[7][2] && !this.board[7][1])
          moves.push({fr:7,fc:4,tr:7,tc:2,cas:'Q'});
      }
      if (color===B && r===0 && c===4) {
        if (this.castling.bK && !this.board[0][5] && !this.board[0][6])
          moves.push({fr:0,fc:4,tr:0,tc:6,cas:'K'});
        if (this.castling.bQ && !this.board[0][3] && !this.board[0][2] && !this.board[0][1])
          moves.push({fr:0,fc:4,tr:0,tc:2,cas:'Q'});
      }
    }
    return moves;
  }

  // ----------------------------------------------------------------
  // Attack detection (no ep/castling)
  // ----------------------------------------------------------------
  _attacked(r, c, byColor) {
    for (let row=0;row<8;row++)
      for (let col=0;col<8;col++) {
        const p=this.board[row][col];
        if (!p||p.c!==byColor) continue;
        if (this._attackSquares(row,col).some(s=>s.r===r&&s.c===c)) return true;
      }
    return false;
  }

  _attackSquares(r, c) {
    const p=this.board[r][c];
    if (!p) return [];
    const sq=[], {t,c:color}=p, enemy=this.opp(color), dir=color===W?-1:1;
    if (t==='P') {
      for (const dc of [-1,1]) if (this.inB(r+dir,c+dc)) sq.push({r:r+dir,c:c+dc});
    }
    if (t==='N') {
      for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])
        if (this.inB(r+dr,c+dc)) sq.push({r:r+dr,c:c+dc});
    }
    if (t==='B'||t==='Q') {
      for (const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
        let nr=r+dr,nc=c+dc;
        while(this.inB(nr,nc)) { sq.push({r:nr,c:nc}); if (this.board[nr][nc]) break; nr+=dr;nc+=dc; }
      }
    }
    if (t==='R'||t==='Q') {
      for (const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
        let nr=r+dr,nc=c+dc;
        while(this.inB(nr,nc)) { sq.push({r:nr,c:nc}); if (this.board[nr][nc]) break; nr+=dr;nc+=dc; }
      }
    }
    if (t==='K') {
      for (const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]])
        if (this.inB(r+dr,c+dc)) sq.push({r:r+dr,c:c+dc});
    }
    return sq;
  }

  _findKing(color) {
    for (let r=0;r<8;r++) for (let c=0;c<8;c++)
      if (this.board[r][c]?.t==='K' && this.board[r][c]?.c===color) return {r,c};
    return null;
  }

  inCheck(color) {
    const k=this._findKing(color); if (!k) return false;
    return this._attacked(k.r,k.c,this.opp(color));
  }

  // ----------------------------------------------------------------
  // Make / Undo Move
  // ----------------------------------------------------------------
  makeMove(mv, promo='Q') {
    const {fr,fc,tr,tc} = mv;
    const piece    = this.board[fr][fc];
    const captured = this.board[tr][tc];
    const snap = {
      mv, captured,
      castling:    {...this.castling},
      enPassant:   this.enPassant,
      halfMoves:   this.halfMoves,
      fullMoves:   this.fullMoves,
      epCapSq:     null,
      wasPromo:    false
    };

    this.board[tr][tc] = piece;
    this.board[fr][fc] = null;

    // En passant capture
    if (mv.ep) {
      snap.epCapSq = {r:fr, c:tc};
      this.board[fr][tc] = null;
    }

    // Castling rook
    if (mv.cas==='K') { this.board[tr][5]=this.board[tr][7]; this.board[tr][7]=null; }
    if (mv.cas==='Q') { this.board[tr][3]=this.board[tr][0]; this.board[tr][0]=null; }

    // Promotion
    if (piece.t==='P' && (tr===0||tr===7)) {
      this.board[tr][tc]={t:promo,c:piece.c};
      snap.wasPromo=true;
    }

    // Update en passant
    this.enPassant = mv.dp ? {r:(fr+tr)/2, c:fc} : null;

    // Update castling rights
    if (piece.t==='K') {
      if (piece.c===W) { this.castling.wK=false; this.castling.wQ=false; }
      else             { this.castling.bK=false; this.castling.bQ=false; }
    }
    if (piece.t==='R') {
      if (fr===7&&fc===7) this.castling.wK=false;
      if (fr===7&&fc===0) this.castling.wQ=false;
      if (fr===0&&fc===7) this.castling.bK=false;
      if (fr===0&&fc===0) this.castling.bQ=false;
    }

    this.halfMoves = (piece.t==='P'||captured) ? 0 : this.halfMoves+1;
    if (this.turn===B) this.fullMoves++;
    this.turn = this.opp(this.turn);
    this._recordPosition();
    this.history.push(snap);
    return snap;
  }

  undoMove() {
    if (!this.history.length) return;
    const snap = this.history.pop();
    const {mv, captured, epCapSq} = snap;
    const {fr,fc,tr,tc} = mv;
    const piece = this.board[tr][tc];

    this.board[fr][fc] = snap.wasPromo ? {t:'P',c:piece.c} : piece;
    this.board[tr][tc] = captured;
    if (epCapSq) { this.board[epCapSq.r][epCapSq.c]={t:'P',c:this.opp(piece.c)}; this.board[tr][tc]=null; }
    if (mv.cas==='K') { this.board[tr][7]=this.board[tr][5]; this.board[tr][5]=null; }
    if (mv.cas==='Q') { this.board[tr][0]=this.board[tr][3]; this.board[tr][3]=null; }

    this.castling  = snap.castling;
    this.enPassant = snap.enPassant;
    this.halfMoves = snap.halfMoves;
    this.fullMoves = snap.fullMoves;
    this.turn      = this.opp(this.turn);
    this._unrecordPosition();
  }

  // ----------------------------------------------------------------
  // Legal moves
  // ----------------------------------------------------------------
  legalMovesFrom(r, c) {
    return this._pseudoMoves(r,c).filter(mv => {
      // Castling: king not in check & not passing through check
      if (mv.cas) {
        if (this.inCheck(this.board[r][c].c)) return false;
        const midC = mv.cas==='K' ? 5 : 3;
        if (this._attacked(r,midC,this.opp(this.board[r][c].c))) return false;
      }
      this.makeMove(mv);
      const ok = !this.inCheck(this.opp(this.turn));
      this.undoMove();
      return ok;
    });
  }

  allLegalMoves(color) {
    const all=[];
    for (let r=0;r<8;r++) for (let c=0;c<8;c++)
      if (this.board[r][c]?.c===color) all.push(...this.legalMovesFrom(r,c));
    return all;
  }

  isCheckmate(color) { return this.inCheck(color) && !this.allLegalMoves(color).length; }
  isStalemate(color) { return !this.inCheck(color) && !this.allLegalMoves(color).length; }
  isDraw50()         { return this.halfMoves>=100; }

  // Threefold Repetition: same position appeared 3+ times
  isThreefoldRepetition() {
    const hash = this._positionHash();
    return (this.positionHistory[hash] || 0) >= 3;
  }

  // Insufficient Material: positions where checkmate is impossible
  isInsufficientMaterial() {
    const pieces = { w: [], b: [] };
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        if (p) pieces[p.c].push({ t: p.t, r, c });
      }
    const wp = pieces.w, bp = pieces.b;
    const wTypes = wp.map(p => p.t).sort().join('');
    const bTypes = bp.map(p => p.t).sort().join('');

    // King vs King
    if (wTypes === 'K' && bTypes === 'K') return true;
    // King vs King+Bishop
    if (wTypes === 'K' && bTypes === 'BK') return true;
    if (wTypes === 'BK' && bTypes === 'K') return true;
    // King vs King+Knight
    if (wTypes === 'K' && bTypes === 'KN') return true;
    if (wTypes === 'KN' && bTypes === 'K') return true;
    // King+Bishop vs King+Bishop (same color bishops)
    if (wTypes === 'BK' && bTypes === 'BK') {
      const wb = wp.find(p => p.t === 'B');
      const bb = bp.find(p => p.t === 'B');
      if ((wb.r + wb.c) % 2 === (bb.r + bb.c) % 2) return true;
    }
    return false;
  }

  updateGameState() {
    const c = this.turn;
    if      (this.isCheckmate(c))          { this.gameState='checkmate';      this.winner=this.opp(c); }
    else if (this.isStalemate(c))          { this.gameState='stalemate';      this.winner=null; }
    else if (this.isDraw50())              { this.gameState='draw';           this.winner=null; }
    else if (this.isThreefoldRepetition()) { this.gameState='repetition';     this.winner=null; }
    else if (this.isInsufficientMaterial()){ this.gameState='insufficient';   this.winner=null; }
    else                                   { this.gameState='playing';        this.winner=null; }
  }

  // ----------------------------------------------------------------
  // Evaluation & Minimax AI
  // ----------------------------------------------------------------
  evaluate() {
    let score = 0;
    for (let r=0;r<8;r++) {
      for (let c=0;c<8;c++) {
        const p=this.board[r][c]; if (!p) continue;
        const pstRow = p.c===W ? r : 7-r;
        const val = PIECE_VALUES[p.t] + (PST[p.t]?.[pstRow]?.[c]||0);
        score += p.c===W ? val : -val;
      }
    }
    return score;
  }

  minimax(depth, alpha, beta, maximizing) {
    if (depth===0) return this.evaluate();
    const color = maximizing ? W : B;
    const moves = this.allLegalMoves(color);
    if (!moves.length) {
      if (this.inCheck(color)) return maximizing ? -99999-depth : 99999+depth;
      return 0; // stalemate
    }
    // Move ordering: captures first
    moves.sort((a,b)=>{
      const capB=this.board[b.tr][b.tc], capA=this.board[a.tr][a.tc];
      return (capB?PIECE_VALUES[capB.t]:0)-(capA?PIECE_VALUES[capA.t]:0);
    });
    if (maximizing) {
      let best=-Infinity;
      for (const mv of moves) {
        this.makeMove(mv);
        best=Math.max(best,this.minimax(depth-1,alpha,beta,false));
        this.undoMove();
        alpha=Math.max(alpha,best);
        if (beta<=alpha) break;
      }
      return best;
    } else {
      let best=Infinity;
      for (const mv of moves) {
        this.makeMove(mv);
        best=Math.min(best,this.minimax(depth-1,alpha,beta,true));
        this.undoMove();
        beta=Math.min(beta,best);
        if (beta<=alpha) break;
      }
      return best;
    }
  }

  getBestMove(depth) {
    const moves = this.allLegalMoves(this.turn);
    if (!moves.length) return null;
    const maximize = this.turn===W;
    let bestScore = maximize ? -Infinity : Infinity;
    let bestMove  = moves[0];
    // shuffle for variety
    moves.sort(()=>Math.random()-0.5);
    // capture ordering
    moves.sort((a,b)=>{
      const capA=this.board[a.tr][a.tc], capB=this.board[b.tr][b.tc];
      return (capB?PIECE_VALUES[capB.t]:0)-(capA?PIECE_VALUES[capA.t]:0);
    });
    for (const mv of moves) {
      this.makeMove(mv);
      const score=this.minimax(depth-1,-Infinity,Infinity,!maximize);
      this.undoMove();
      if (maximize ? score>bestScore : score<bestScore) { bestScore=score; bestMove=mv; }
    }
    return bestMove;
  }

  // ----------------------------------------------------------------
  // Position hashing (for threefold repetition)
  // ----------------------------------------------------------------
  _positionHash() {
    let hash = '';
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        const p = this.board[r][c];
        hash += p ? (p.c + p.t) : '--';
      }
    hash += '|' + this.turn;
    hash += '|' + (this.castling.wK?'1':'0') + (this.castling.wQ?'1':'0')
                + (this.castling.bK?'1':'0') + (this.castling.bQ?'1':'0');
    hash += '|' + (this.enPassant ? this.enPassant.r+''+this.enPassant.c : '-');
    return hash;
  }

  _recordPosition() {
    const hash = this._positionHash();
    this.positionHistory[hash] = (this.positionHistory[hash] || 0) + 1;
  }

  _unrecordPosition() {
    const hash = this._positionHash();
    if (this.positionHistory[hash]) this.positionHistory[hash]--;
    if (this.positionHistory[hash] <= 0) delete this.positionHistory[hash];
  }

  // ----------------------------------------------------------------
  // Helpers
  // ----------------------------------------------------------------
  pieceUnicode(piece) {
    return piece ? PIECE_UNICODE[piece.c+piece.t] : '';
  }

  toAN(r,c) {
    return String.fromCharCode(97+c)+(8-r);
  }

  moveSAN(mv) {
    if (mv.cas) return mv.cas === 'K' ? 'O-O' : 'O-O-O';
    const p=this.board[mv.fr][mv.fc];
    if (!p) return '';
    const pieceChar = p.t==='P' ? '' : p.t;
    const cap = this.board[mv.tr][mv.tc]||mv.ep ? 'x' : '';
    const fromFile = p.t==='P'&&cap ? String.fromCharCode(97+mv.fc) : '';
    return pieceChar+fromFile+cap+this.toAN(mv.tr,mv.tc);
  }
}

// ---- Timer ----
class Timer {
  constructor(seconds, onTick, onExpire) {
    this.remaining = seconds;
    this.onTick    = onTick;
    this.onExpire  = onExpire;
    this._id       = null;
  }
  start() {
    this.stop();
    this._id = setInterval(()=>{
      this.remaining--;
      this.onTick(this.remaining);
      if (this.remaining<=0) { this.stop(); this.onExpire(); }
    }, 1000);
  }
  stop()  { clearInterval(this._id); this._id=null; }
  reset(s){ this.stop(); this.remaining=s; this.onTick(this.remaining); }
  format(s){ const m=Math.floor(s/60),sec=s%60; return `${m}:${String(sec).padStart(2,'0')}`; }
}

// ---- CommonJS export (for server-side validation) ----
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ChessEngine, Timer };
}
