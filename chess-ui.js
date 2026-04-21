/**
 * chess-ui.js — UI Manager for Royal Chess
 */

// ================================================================
// Strings (Arabic / English)
// ================================================================
const STRINGS = {
  ar: {
    whiteTurn:    'دور الأبيض ♔',
    blackTurn:    'دور الأسود ♚',
    whiteCheck:   'كشّ على الملك الأبيض! ⚠',
    blackCheck:   'كشّ على الملك الأسود! ⚠',
    checkmate:    'كش مات!',
    stalemate:    'تعادل — وقفة ملكية!',
    draw:         'تعادل — القاعدة 50 حركة',
    repetition:   'تعادل — تكرار ثلاثي!',
    insufficient: 'تعادل — عدم كفاية المواد!',
    whiteWins:    '🏆 فاز الأبيض!',
    blackWins:    '🏆 فاز الأسود!',
    aiThinking:   'الكمبيوتر يفكر',
    promoTitle:   'اختر ترقية البيدق',
    newGame:      'لعبة جديدة',
    undo:         'تراجع',
    flip:         'قلب اللوح',
    langBtn:      'English',
    moveHistory:  'سجل الحركات',
    difficulty:   'مستوى الصعوبة',
    easy:         'سهل',
    medium:       'متوسط',
    hard:         'صعب',
    pvp:          'لاعب ضد لاعب',
    ai:           'ضد الكمبيوتر',
    playerColor:  'لون اللاعب',
    white:        'أبيض ♔',
    black:        'أسود ♚',
    timeExpired:  'انتهى الوقت!',
    whitePlayer:  'الملك الأبيض',
    blackPlayer:  'الملك الأسود',
    gameMode:     'وضع اللعب',
    controls:     'التحكم',
    scoreWhite:   'الأبيض',
    scoreBlack:   'الأسود',
    playAgain:    'العب مجدداً',
  },
  en: {
    whiteTurn:    'White to Move ♔',
    blackTurn:    'Black to Move ♚',
    whiteCheck:   'White King in Check! ⚠',
    blackCheck:   'Black King in Check! ⚠',
    checkmate:    'Checkmate!',
    stalemate:    'Stalemate — Draw!',
    draw:         'Draw — 50-move rule',
    repetition:   'Draw — Threefold Repetition!',
    insufficient: 'Draw — Insufficient Material!',
    whiteWins:    '🏆 White Wins!',
    blackWins:    '🏆 Black Wins!',
    aiThinking:   'Computer is thinking',
    promoTitle:   'Promote Pawn',
    newGame:      'New Game',
    undo:         'Undo',
    flip:         'Flip Board',
    langBtn:      'عربي',
    moveHistory:  'Move History',
    difficulty:   'Difficulty',
    easy:         'Easy',
    medium:       'Medium',
    hard:         'Hard',
    pvp:          'Player vs Player',
    ai:           'vs Computer',
    playerColor:  'Your Color',
    white:        'White ♔',
    black:        'Black ♚',
    timeExpired:  'Time Expired!',
    whitePlayer:  'White King',
    blackPlayer:  'Black King',
    gameMode:     'Game Mode',
    controls:     'Controls',
    scoreWhite:   'White',
    scoreBlack:   'Black',
    playAgain:    'Play Again',
  }
};

// Piece names for promotion
const PROMO_PIECES = ['Q','R','B','N'];
const PROMO_UNICODE_W = { Q:'♕', R:'♖', B:'♗', N:'♘' };
const PROMO_UNICODE_B = { Q:'♛', R:'♜', B:'♝', N:'♞' };

// ================================================================
// UIManager
// ================================================================
class UIManager {
  constructor() {
    this.engine      = new ChessEngine();
    this.lang        = 'ar';
    this.flipped     = false;        // board orientation
    this.selected    = null;         // {r,c} selected cell
    this.legalMoves  = [];           // legal moves for selected piece
    this.lastMove    = null;         // {fr,fc,tr,tc}
    this.gameMode    = 'ai';         // 'pvp' | 'ai' | 'online'
    this.playerColor = W;            // human's color in AI mode
    this.myColor     = W;            // actual player color in online mode
    this.aiDepth     = 3;            // minimax depth
    this.aiThinking  = false;
    this.socket      = typeof io !== 'undefined' ? io() : null;
    this.roomCode    = null;
    this.scores      = { w:0, b:0 };
    this.INIT_TIME   = 600;          // 10 min per side
    this.timers      = {};
    this.sanHistory  = [];           // parallel SAN strings for undo rebuild
    this._initSounds();
    this._initAIWorker();
    this._build();
    this._startNewGame();
  }

  _initAIWorker() {
    this.aiWorker = new Worker('ai-worker.js');
    this.aiWorker.onmessage = (e) => {
      if (!this.aiThinking) return; // ignore if game state changed
      this.aiThinking = false;
      document.querySelector('.status-bar').classList.remove('ai-thinking');
      const bestMove = e.data;
      if (bestMove) this._executeMove(bestMove);
    };
  }

  get s() { return STRINGS[this.lang]; }

  // ----------------------------------------------------------------
  // Build DOM references
  // ----------------------------------------------------------------
  _build() {
    this.boardEl    = document.getElementById('chess-board');
    this.statusText = document.getElementById('status-text');
    this.statusIcon = document.getElementById('status-icon');
    this.timerW     = document.getElementById('timer-white');
    this.timerB     = document.getElementById('timer-black');
    this.cardW      = document.getElementById('card-white');
    this.cardB      = document.getElementById('card-black');
    this.capW       = document.getElementById('captured-by-white');
    this.capB       = document.getElementById('captured-by-black');
    this.histEl     = document.getElementById('move-history');
    this.scoreElW   = document.getElementById('score-white');
    this.scoreElB   = document.getElementById('score-black');
    this.modeSelect = document.getElementById('game-mode');
    this.promoModal = document.getElementById('promotion-modal');
    this.gameoverModal = document.getElementById('gameover-modal');

    // Timers
    this.timers.w = new Timer(this.INIT_TIME,
      s => { this.timerW.textContent = this.timers.w.format(s); this.timerW.classList.toggle('danger', s<30); },
      () => this._timeExpired(W)
    );
    this.timers.b = new Timer(this.INIT_TIME,
      s => { this.timerB.textContent = this.timers.b.format(s); this.timerB.classList.toggle('danger', s<30); },
      () => this._timeExpired(B)
    );

    // Event listeners
    this.boardEl.addEventListener('click', e => this._onCellClick(e));
    document.getElementById('btn-new-game').addEventListener('click', () => this._startNewGame());
    document.getElementById('btn-undo').addEventListener('click',     () => this._undo());
    document.getElementById('btn-flip').addEventListener('click',     () => this._flipBoard());
    document.getElementById('btn-lang').addEventListener('click',     () => this._toggleLang());
    document.getElementById('btn-play-again').addEventListener('click',() => this._startNewGame());
    this.modeSelect.addEventListener('change', e => {
      this.gameMode = e.target.value;
      document.getElementById('ai-difficulty-group').style.display = this.gameMode==='ai' ? '' : 'none';
      if (this.gameMode === 'online') {
        document.getElementById('online-modal').style.display = 'flex';
        document.getElementById('online-actions').style.display = 'block';
        document.getElementById('online-waiting').style.display = 'none';
      }
    });

    document.getElementById('btn-create-room')?.addEventListener('click', () => {
      if(this.socket) this.socket.emit('createRoom');
    });
    document.getElementById('btn-join-room')?.addEventListener('click', () => {
      const code = document.getElementById('join-room-input').value.trim();
      if(code && this.socket) this.socket.emit('joinRoom', code);
    });
    document.getElementById('btn-cancel-online')?.addEventListener('click', () => {
      document.getElementById('online-modal').style.display = 'none';
      this.modeSelect.value = 'ai';
      this.modeSelect.dispatchEvent(new Event('change'));
    });

    this._setupSocket();
    document.querySelectorAll('.diff-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach(b=>b.classList.remove('active'));
        btn.classList.add('active');
        this.aiDepth = parseInt(btn.dataset.level);
      });
    });
    document.querySelectorAll('.color-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.color-btn').forEach(b=>b.classList.remove('active'));
        btn.classList.add('active');
        this.playerColor = btn.dataset.color;
      });
    });

    // Particles
    this._spawnParticles();
    // Coords
    this._buildCoords();
  }

  _spawnParticles() {
    const container = document.getElementById('particles');
    for (let i=0;i<35;i++) {
      const p=document.createElement('div');
      p.className='particle';
      p.style.cssText=`
        left:${Math.random()*100}%;
        --dur:${6+Math.random()*10}s;
        --delay:${Math.random()*8}s;
        --dx:${(Math.random()-0.5)*80}px;
        width:${1+Math.random()*3}px;
        height:${1+Math.random()*3}px;
        opacity:${0.2+Math.random()*0.5};
      `;
      container.appendChild(p);
    }
  }

  _buildCoords() {
    const left   = document.getElementById('coords-left');
    const right  = document.getElementById('coords-right');
    const top    = document.querySelector('.board-coords-top');
    left.innerHTML=''; right.innerHTML=''; if(top) top.innerHTML='';

    // Arabic file letters: أ ب ج د هـ و ز ح (a–h)
    const arFiles = ['أ','ب','ج','د','هـ','و','ز','ح'];
    // Top coordinate letters
    if (top) {
      for (let c=0;c<8;c++) {
        const el=document.createElement('span');
        el.textContent = this.flipped ? arFiles[7-c] : arFiles[c];
        top.appendChild(el);
      }
    }
    // Side rank numbers
    for (let r=0;r<8;r++) {
      const num = this.flipped ? r+1 : 8-r;
      [left, right].forEach(panel => {
        const el=document.createElement('span');
        el.textContent=num;
        panel.appendChild(el);
      });
    }
  }

  _setupSocket() {
    if (!this.socket) return;
    
    this.socket.on('roomCreated', (data) => {
      this.roomCode = data.roomCode;
      this.myColor = data.color;
      document.getElementById('online-actions').style.display = 'none';
      document.getElementById('online-waiting').style.display = 'block';
      document.getElementById('display-room-code').textContent = this.roomCode;
    });

    this.socket.on('roomJoined', (data) => {
      this.roomCode = data.roomCode;
      this.myColor = data.color;
    });

    this.socket.on('gameStarted', () => {
      document.getElementById('online-modal').style.display = 'none';
      this._startNewGame();
      if (this.myColor === B && !this.flipped) {
        this.flipped = true;
        this._buildCoords();
      } else if (this.myColor === W && this.flipped) {
        this.flipped = false;
        this._buildCoords();
      }
      this._renderBoard();
      alert(this.lang === 'ar' ? 'بدأت اللعبة المباشرة!' : 'Online game started!');
    });

    this.socket.on('opponentMoved', (data) => {
      if (this.gameMode !== 'online') return;
      this._executeMove(data.move, data.promo, true);
    });

    this.socket.on('roomError', (msg) => {
      alert(msg);
    });

    this.socket.on('opponentDisconnected', () => {
      if (this.gameMode !== 'online') return;
      alert(this.lang === 'ar' ? 'انقطع اتصال الخصم.' : 'Opponent disconnected.');
      this.roomCode = null;
    });

    this.socket.on('gameOver', (data) => {
      if (this.gameMode !== 'online') return;
      this.engine.gameState = data.state;
      this.engine.winner    = data.winner;
      this._showGameOver();
    });
  }

  // ----------------------------------------------------------------
  // New game
  // ----------------------------------------------------------------
  _startNewGame() {
    this.engine.reset();
    this.selected   = null;
    this.legalMoves = [];
    this.lastMove   = null;
    this.aiThinking = false;
    this.sanHistory = [];
    this.flipped    = false;   // ← إعادة ضبط اتجاه اللوح لكل لعبة جديدة
    this.gameoverModal.style.display='none';
    this.promoModal.style.display='none';

    this.timers.w.reset(this.INIT_TIME);
    this.timers.b.reset(this.INIT_TIME);

    document.getElementById('move-history').innerHTML='';
    this.capW.innerHTML=''; this.capB.innerHTML='';

    this._buildCoords();       // ← إعادة رسم الإحداثيات بعد إعادة الضبط
    this._renderBoard();
    this._updateStatus();
    this._startActiveTimer();

    // If AI goes first (player chose black)
    if (this.gameMode==='ai' && this.playerColor===B) {
      setTimeout(()=>this._aiMove(), 400);
    }
  }

  // ----------------------------------------------------------------
  // Board Rendering
  // ----------------------------------------------------------------
  _renderBoard() {
    this.boardEl.innerHTML='';
    for (let visRow=0;visRow<8;visRow++) {
      for (let visCol=0;visCol<8;visCol++) {
        const r = this.flipped ? 7-visRow : visRow;
        const c = this.flipped ? 7-visCol : visCol;
        const cell = document.createElement('div');
        cell.className = 'cell ' + ((r+c)%2===0 ? 'light' : 'dark');
        cell.dataset.r = r;
        cell.dataset.c = c;

        // Last move highlight
        if (this.lastMove &&
            ((r===this.lastMove.fr&&c===this.lastMove.fc)||(r===this.lastMove.tr&&c===this.lastMove.tc)))
          cell.classList.add('last-move');

        // Selected
        if (this.selected?.r===r && this.selected?.c===c)
          cell.classList.add('selected');

        // Legal move dots
        const isLegal = this.legalMoves.find(m=>m.tr===r&&m.tc===c);
        if (isLegal) {
          cell.classList.add(this.engine.board[r][c] ? 'legal-capture' : 'legal-move');
        }

        // Check highlight
        const piece = this.engine.board[r][c];
        if (piece?.t==='K' && this.engine.inCheck(piece.c))
          cell.classList.add('in-check');

        // Piece
        if (piece) {
          const pieceEl=document.createElement('span');
          pieceEl.className=`piece ${piece.c===W?'white':'black'}`;
          pieceEl.textContent=this.engine.pieceUnicode(piece);
          if (this.lastMove && r===this.lastMove.tr && c===this.lastMove.tc)
            pieceEl.classList.add('just-moved');
          cell.appendChild(pieceEl);
        }

        this.boardEl.appendChild(cell);
      }
    }
    // Active player cards
    this.cardW.classList.toggle('active', this.engine.turn===W);
    this.cardB.classList.toggle('active', this.engine.turn===B);
  }

  // ----------------------------------------------------------------
  // Click handling
  // ----------------------------------------------------------------
  _onCellClick(e) {
    if (this.aiThinking || this.engine.gameState!=='playing') return;
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const r=parseInt(cell.dataset.r), c=parseInt(cell.dataset.c);

    // AI mode — only allow human's color
    if (this.gameMode==='ai' && this.engine.turn!==this.playerColor) return;
    
    // Online mode — only allow myColor
    if (this.gameMode==='online' && this.engine.turn!==this.myColor) return;

    const piece = this.engine.board[r][c];

    // If something is selected
    if (this.selected) {
      const mv = this.legalMoves.find(m=>m.tr===r&&m.tc===c);
      if (mv) {
        // Promotion?
        if (this.engine.board[this.selected.r][this.selected.c]?.t==='P' && (r===0||r===7)) {
          this._showPromotion(mv);
          return;
        }
        this._executeMove(mv);
        return;
      }
    }

    // Select own piece
    if (piece && piece.c===this.engine.turn) {
      this.selected   = {r,c};
      this.legalMoves = this.engine.legalMovesFrom(r,c);
      this._renderBoard();
    } else {
      this.selected   = null;
      this.legalMoves = [];
      this._renderBoard();
    }
  }

  // ----------------------------------------------------------------
  // Execute move
  // ----------------------------------------------------------------
  _executeMove(mv, promo='Q', isRemote=false) {
    if (this.gameMode === 'online' && !isRemote) {
      if (this.socket) this.socket.emit('move', { roomCode: this.roomCode, move: mv, promo });
    }
    const movingColor = this.engine.turn;
    const captured    = this.engine.board[mv.tr][mv.tc] || (mv.ep ? {t:'P',c:this.engine.opp(movingColor)} : null);

    const san = this._buildSAN(mv, promo);
    this.engine.makeMove(mv, promo);
    this.engine.updateGameState();

    // Append check/checkmate markers to SAN
    const gs = this.engine.gameState;
    let sanFinal = san;
    if (gs === 'checkmate') sanFinal += '#';
    else if (this.engine.inCheck(this.engine.turn)) sanFinal += '+';

    this.lastMove   = mv;
    this.selected   = null;
    this.legalMoves = [];

    // Play sound effects
    if (gs === 'checkmate')                    this._playSound('gameEnd');
    else if (this.engine.inCheck(this.engine.turn)) this._playSound('check');
    else if (captured)                          this._playSound('capture');
    else if (mv.cas)                            this._playSound('castle');
    else                                        this._playSound('move');

    // Update history
    this._addMoveToHistory(sanFinal, movingColor);
    this.sanHistory.push({ san: sanFinal, color: movingColor });
    // Update captured
    if (captured) this._addCaptured(captured, movingColor);

    this._renderBoard();
    this._updateStatus();
    this._switchTimers();

    if (this.engine.gameState!=='playing') {
      this._showGameOver();
      return;
    }

    // AI turn
    if (this.gameMode==='ai' && this.engine.turn!==this.playerColor) {
      setTimeout(()=>this._aiMove(), 300);
    }
  }

  // ----------------------------------------------------------------
  // AI Move
  // ----------------------------------------------------------------
  _aiMove() {
    if (this.engine.gameState!=='playing') return;
    this.aiThinking=true;
    this.statusText.textContent=this.s.aiThinking;
    this.statusIcon.textContent='🤔';
    document.querySelector('.status-bar').classList.add('ai-thinking');

    // Send state to worker
    this.aiWorker.postMessage({
      depth: this.aiDepth,
      state: {
        board: this.engine.board,
        turn: this.engine.turn,
        castling: this.engine.castling,
        enPassant: this.engine.enPassant,
        halfMoves: this.engine.halfMoves,
        fullMoves: this.engine.fullMoves,
        positionHistory: this.engine.positionHistory
      }
    });
  }

  // ----------------------------------------------------------------
  // Promotion dialog
  // ----------------------------------------------------------------
  _showPromotion(mv) {
    const promotingColor = this.engine.turn;
    const promoOpts = document.getElementById('promotion-options');
    promoOpts.innerHTML='';
    const uni = promotingColor===W ? PROMO_UNICODE_W : PROMO_UNICODE_B;
    PROMO_PIECES.forEach(type => {
      const btn=document.createElement('div');
      btn.className='promo-piece';
      btn.textContent=uni[type];
      btn.title=type;
      btn.addEventListener('click',()=>{
        this.promoModal.style.display='none';
        this._executeMove(mv, type);
      });
      promoOpts.appendChild(btn);
    });
    this.promoModal.style.display='flex';
  }

  // ----------------------------------------------------------------
  // Status update
  // ----------------------------------------------------------------
  _updateStatus() {
    const gs = this.engine.gameState;
    const t  = this.engine.turn;
    if (gs==='playing') {
      if (this.engine.inCheck(t)) {
        this.statusText.textContent = t===W ? this.s.whiteCheck : this.s.blackCheck;
        this.statusIcon.textContent = '⚠';
      } else {
        this.statusText.textContent = t===W ? this.s.whiteTurn : this.s.blackTurn;
        this.statusIcon.textContent = t===W ? '♔' : '♚';
      }
    }
  }

  // ----------------------------------------------------------------
  // Game Over
  // ----------------------------------------------------------------
  _showGameOver() {
    const w   = this.engine.winner;
    const gs  = this.engine.gameState;
    let title = '', sub='';
    if (gs==='checkmate') {
      title=this.s.checkmate;
      sub=w===W ? this.s.whiteWins : this.s.blackWins;
      if (w===W) this.scores.w++; else this.scores.b++;
    } else {
      if      (gs==='stalemate')    title=this.s.stalemate;
      else if (gs==='repetition')   title=this.s.repetition;
      else if (gs==='insufficient') title=this.s.insufficient;
      else                          title=this.s.draw;
      sub='½ — ½';
    }
    if (gs !== 'checkmate') this._playSound('gameEnd');
    this.scoreElW.textContent=this.scores.w;
    this.scoreElB.textContent=this.scores.b;
    document.getElementById('gameover-title').textContent=title;
    document.getElementById('gameover-sub').textContent=sub;
    this.gameoverModal.style.display='flex';
    this.timers.w.stop(); this.timers.b.stop();
  }

  // ----------------------------------------------------------------
  // Timer management
  // ----------------------------------------------------------------
  _startActiveTimer() {
    this.timers.w.stop(); this.timers.b.stop();
    if (this.engine.turn===W) this.timers.w.start();
    else                       this.timers.b.start();
  }
  _switchTimers() {
    this.timers.w.stop(); this.timers.b.stop();
    if (this.engine.gameState!=='playing') return;
    if (this.engine.turn===W) this.timers.w.start();
    else                       this.timers.b.start();
  }
  _timeExpired(color) {
    this.engine.gameState='checkmate';
    this.engine.winner=this.engine.opp(color);
    this._showGameOver();
  }

  // ----------------------------------------------------------------
  // Move history display
  // ----------------------------------------------------------------
  _addMoveToHistory(san, color) {
    if (!this.histEl) return;
    if (color===W) {
      const row=document.createElement('div');
      row.className='move-row';
      const moveNum = this.engine.fullMoves - 1;
      row.innerHTML=`<span class="move-num">${moveNum}.</span><span class="move-w">${san}</span><span class="move-b"></span>`;
      this.histEl.appendChild(row);
    } else {
      const lastRow=this.histEl.lastElementChild;
      if (lastRow) {
        const bSpan=lastRow.querySelector('.move-b');
        if (bSpan) bSpan.textContent=san;
      }
    }
    this.histEl.scrollTop=this.histEl.scrollHeight;
  }

  _addCaptured(piece, byColor) {
    // The capturing side's captured panel
    const panel = byColor===W ? this.capW : this.capB;
    const span=document.createElement('span');
    span.textContent=this.engine.pieceUnicode(piece);
    panel.appendChild(span);
  }

  // ----------------------------------------------------------------
  // SAN building (simplified)
  // ----------------------------------------------------------------
  _buildSAN(mv, promo) {
    const {fr,fc,tr,tc}=mv;
    const piece=this.engine.board[fr][fc];
    if (!piece) return '';
    const pChar = piece.t==='P' ? '' : piece.t;
    const capSym = (this.engine.board[tr][tc]||mv.ep) ? 'x' : '';
    const fromFile= piece.t==='P'&&capSym ? String.fromCharCode(97+fc) : '';
    const toSq   = this.engine.toAN(tr,tc);
    if (mv.cas) return mv.cas==='K' ? 'O-O' : 'O-O-O';
    const promoSfx = (piece.t==='P'&&(tr===0||tr===7)&&promo) ? '='+promo : '';
    return pChar+fromFile+capSym+toSq+promoSfx;
  }

  // ----------------------------------------------------------------
  // Undo
  // ----------------------------------------------------------------
  _undo() {
    // لا تسمح بالتراجع أثناء تفكير الكمبيوتر أو لا توجد حركات
    if (this.aiThinking || !this.engine.history.length) return;
    // لا تسمح بالتراجع في وضع الأونلاين
    if (this.gameMode === 'online') return;

    if (this.gameMode==='ai') {
      this.engine.undoMove(); // undo AI move
      if (this.sanHistory.length) this.sanHistory.pop();
      if (this.engine.history.length) {
        this.engine.undoMove(); // undo player move
        if (this.sanHistory.length) this.sanHistory.pop();
      }
    } else {
      this.engine.undoMove();
      if (this.sanHistory.length) this.sanHistory.pop();
    }

    this.engine.gameState='playing';
    this.selected=null; this.legalMoves=[];
    this.lastMove=this.engine.history.length
      ? this.engine.history[this.engine.history.length-1].mv
      : null;

    // إعادة رسم الإحداثيات (تحمي من أي اختلاف في الاتجاه)
    this._buildCoords();
    this._rebuildHistoryDisplay();
    this._renderBoard();
    this._updateStatus();
    this._startActiveTimer();
    this.gameoverModal.style.display='none';
  }

  _rebuildHistoryDisplay() {
    if (!this.histEl) return;
    this.histEl.innerHTML = '';
    let moveNum = 1;
    for (let i = 0; i < this.sanHistory.length; i++) {
      const { san, color } = this.sanHistory[i];
      if (color === W) {
        const row = document.createElement('div');
        row.className = 'move-row';
        row.innerHTML = `<span class="move-num">${moveNum}.</span><span class="move-w">${san}</span><span class="move-b"></span>`;
        this.histEl.appendChild(row);
        moveNum++;
      } else {
        const lastRow = this.histEl.lastElementChild;
        if (lastRow) {
          const bSpan = lastRow.querySelector('.move-b');
          if (bSpan) bSpan.textContent = san;
        }
      }
    }
    this.histEl.scrollTop = this.histEl.scrollHeight;
  }

  // ----------------------------------------------------------------
  // Sound System (Web Audio API — no external files needed)
  // ----------------------------------------------------------------
  _initSounds() {
    this.audioCtx = null; // lazy init on first interaction
  }

  _ensureAudioCtx() {
    if (!this.audioCtx) {
      this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
    return this.audioCtx;
  }

  _playSound(type) {
    try {
      const ctx = this._ensureAudioCtx();
      const now = ctx.currentTime;

      switch (type) {
        case 'move': {
          // Soft wood tap
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(800, now);
          osc.frequency.exponentialRampToValueAtTime(300, now + 0.08);
          gain.gain.setValueAtTime(0.3, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now); osc.stop(now + 0.1);
          break;
        }
        case 'capture': {
          // Impact thud
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(200, now);
          osc.frequency.exponentialRampToValueAtTime(80, now + 0.15);
          gain.gain.setValueAtTime(0.4, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now); osc.stop(now + 0.2);
          break;
        }
        case 'castle': {
          // Double slide
          [0, 0.1].forEach(delay => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(600, now + delay);
            osc.frequency.exponentialRampToValueAtTime(400, now + delay + 0.08);
            gain.gain.setValueAtTime(0.25, now + delay);
            gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.12);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now + delay); osc.stop(now + delay + 0.12);
          });
          break;
        }
        case 'check': {
          // Alert tone
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(1200, now);
          osc.frequency.setValueAtTime(900, now + 0.1);
          osc.frequency.setValueAtTime(1200, now + 0.2);
          gain.gain.setValueAtTime(0.2, now);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
          osc.connect(gain).connect(ctx.destination);
          osc.start(now); osc.stop(now + 0.3);
          break;
        }
        case 'gameEnd': {
          // Triumphant chord
          [523.25, 659.25, 783.99].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now + i * 0.12);
            gain.gain.setValueAtTime(0.2, now + i * 0.12);
            gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.6);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now + i * 0.12); osc.stop(now + i * 0.12 + 0.6);
          });
          break;
        }
      }
    } catch (e) {
      // Silently ignore audio errors (e.g. browser autoplay policy)
    }
  }

  // ----------------------------------------------------------------
  // Flip board
  // ----------------------------------------------------------------
  _flipBoard() {
    this.flipped=!this.flipped;
    this._buildCoords();
    this._renderBoard();
  }

  // ----------------------------------------------------------------
  // Language toggle
  // ----------------------------------------------------------------
  _toggleLang() {
    this.lang = this.lang==='ar' ? 'en' : 'ar';
    document.documentElement.lang = this.lang;
    document.documentElement.dir  = this.lang==='ar' ? 'rtl' : 'ltr';
    this._applyLangToUI();
    this._updateStatus();
  }

  _applyLangToUI() {
    document.title = this.lang==='ar' ? 'الشطرنج الملكي | Royal Chess' : 'Royal Chess | الشطرنج الملكي';
    document.querySelector('.title-ar').textContent = this.lang==='ar' ? 'الشطرنج الملكي' : 'Royal Chess';
    document.querySelector('.title-en').textContent = this.lang==='ar' ? 'ROYAL CHESS' : 'الشطرنج الملكي';
    document.getElementById('btn-lang').innerHTML    = `<span class="btn-icon">🌐</span> ${this.s.langBtn}`;
    document.getElementById('btn-new-game').innerHTML= `<span class="btn-icon">⚔</span> ${this.s.newGame}`;
    document.getElementById('btn-undo').innerHTML    = `<span class="btn-icon">↩</span> ${this.s.undo}`;
    document.getElementById('btn-flip').innerHTML    = `<span class="btn-icon">↕</span> ${this.s.flip}`;
    document.getElementById('btn-play-again').textContent = this.s.playAgain;

    // Player names
    document.querySelector('#card-white .player-name-ar').textContent = this.lang==='ar' ? 'الملك الأبيض' : 'White King';
    document.querySelector('#card-black .player-name-ar').textContent = this.lang==='ar' ? 'الملك الأسود' : 'Black King';

    // Selects / buttons
    const modeOpts = this.modeSelect.options;
    modeOpts[0].text=this.s.pvp; modeOpts[1].text=this.s.ai;

    document.querySelectorAll('.diff-btn').forEach(b=>{
      const lvl=parseInt(b.dataset.level);
      b.textContent = lvl===1?this.s.easy : lvl===3?this.s.medium : this.s.hard;
    });
    document.querySelectorAll('.color-btn').forEach(b=>{
      b.textContent = b.dataset.color===W ? this.s.white : this.s.black;
    });

    document.querySelector('.score-box .score-item:first-child .score-label').textContent=this.s.scoreWhite;
    document.querySelector('.score-box .score-item:last-child .score-label').textContent=this.s.scoreBlack;
  }
}

// ================================================================
// Init
// ================================================================
document.addEventListener('DOMContentLoaded', () => {
  window.chessUI = new UIManager();
});
