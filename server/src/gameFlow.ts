import type { Game } from './types.js';
import { broadcastToGame, calculateScore } from './helpers.js';

export function sendNextQuestion(game: Game): void {
  game.playerAnswers.clear();
  for (const player of game.players) {
    player.hasAnswered = false;
    player.answerTime = undefined;
    player.answeredCorrectly = undefined;
  }

  const q = game.questions[game.currentQuestion];
  game.questionStartTime = Date.now();

  broadcastToGame(game, 'question', {
    questionNumber: game.currentQuestion + 1,
    totalQuestions: game.questions.length,
    text: q.text,
    options: q.options,
    timeLimitSec: q.timeLimitSec,
  });

  game.questionTimer = setTimeout(() => endQuestion(game), q.timeLimitSec * 1000);
}

export function endQuestion(game: Game): void {
  if (game.questionTimer) {
    clearTimeout(game.questionTimer);
    game.questionTimer = undefined;
  }

  const q = game.questions[game.currentQuestion];

  const playerResults = game.players.map((player) => {
    const answer = game.playerAnswers.get(player.index);
    const answered = !!answer;
    const correct = answered && answer.answerIndex === q.correctIndex;
    let pointsEarned = 0;
    if (correct && game.questionStartTime) {
      pointsEarned = calculateScore(q.timeLimitSec, answer!.timestamp, game.questionStartTime);
    }
    player.score += pointsEarned;
    return {
      name: player.name,
      answered,
      correct,
      pointsEarned,
      totalScore: player.score,
    };
  });

  broadcastToGame(game, 'question_result', {
    questionIndex: game.currentQuestion,
    correctIndex: q.correctIndex,
    playerResults,
  });

  if (game.currentQuestion >= game.questions.length - 1) {
    setTimeout(() => finishGame(game), 3000);
  } else {
    game.currentQuestion++;
    setTimeout(() => sendNextQuestion(game), 3000);
  }
}

export function finishGame(game: Game): void {
  game.status = 'finished';
  const sorted = [...game.players].sort((a, b) => b.score - a.score);
  const scoreboard = sorted.map((p, i) => ({
    name: p.name,
    score: p.score,
    rank: i + 1,
  }));
  broadcastToGame(game, 'game_finished', { scoreboard });
}
