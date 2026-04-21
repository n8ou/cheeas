// ai-worker.js
// Web Worker for calculating the best move without freezing the UI

importScripts('chess-engine.js');

self.onmessage = function(e) {
  const { depth, state } = e.data;
  
  // Create an engine instance
  const engine = new ChessEngine();
  
  // We reconstruct the exact state of the board
  // Since objects passed through postMessage are deep-cloned,
  // we can directly assign them safely.
  engine.board = state.board;
  engine.turn = state.turn;
  engine.castling = state.castling;
  engine.enPassant = state.enPassant;
  engine.halfMoves = state.halfMoves;
  engine.fullMoves = state.fullMoves;
  engine.positionHistory = state.positionHistory || {};

  // Find the best move
  const bestMove = engine.getBestMove(depth);
  
  // Return the result
  self.postMessage(bestMove);
};
