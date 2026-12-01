import './style.css';
import { onGameState } from './game';
import { net } from './net';
import { backToHome, hasSession } from './session';
import type { RoomInfo } from './shared/types';
import { resetStore, store } from './store';
import { createScreen } from './ui/create';
import { gameOverScreen } from './ui/gameOver';
import { gameScreen } from './ui/gameScreen';
import { introScreen } from './ui/intro';
import { homeScreen } from './ui/home';
import { lobbyScreen } from './ui/lobby';
import { roundOverScreen } from './ui/roundOver';
import { currentScreen, register, showScreen, toast } from './ui/screens';

register('intro', introScreen);
register('home', homeScreen);
register('create', createScreen);
register('lobby', lobbyScreen);
register('game', gameScreen);
register('round_over', roundOverScreen);
register('game_over', gameOverScreen);

/** La fase de la sala decide qué pantalla se ve. */
function routeByPhase(room: RoomInfo) {
  switch (room.phase) {
    case 'lobby':
      showScreen('lobby', true); // se redibuja con cada cambio (jugadores, startRequested, host)
      break;
    case 'playing':
      if (currentScreen() !== 'game') {
        store.game = null; // no mostrar el último frame de la ronda anterior
        store.gameOver = null;
        showScreen('game');
      }
      break;
    case 'round_over':
      if (store.roundOver) showScreen('round_over');
      break;
    case 'game_over':
      if (store.gameOver) showScreen('game_over', true); // se redibuja si cambia el host o los conectados
      break;
  }
}

net.on('joined', (m) => {
  store.playerId = m.playerId;
  store.room = m.room;
  store.roundOver = null;
  store.gameOver = null;
  routeByPhase(m.room);
});

net.on('room_state', (m) => {
  store.room = m.room;
  routeByPhase(m.room);
});

net.on('game_state', (m) => {
  store.game = m.state;
  onGameState(m.state);
});

// round_over y game_over llegan ANTES del room_state con la nueva fase: aquí solo se guardan los datos.
net.on('round_over', (m) => {
  store.roundOver = m;
});

net.on('game_over', (m) => {
  store.gameOver = m;
});

net.on('room_closed', (m) => backToHome(m.reason || 'La sala fue cerrada'));

// Los errores durante create/join los muestra el formulario; aquí solo los de una sesión ya iniciada.
net.on('error', (m) => {
  if (hasSession()) toast(m.message);
});

net.onClose = () => {
  if (hasSession()) backToHome('Se perdió la conexión con el servidor', 'error');
};

resetStore();
showScreen('intro');
