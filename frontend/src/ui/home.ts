import { checkCode, checkNickname, draft, enterRoom } from '../session';
import { button, el, logo } from './dom';
import { showScreen, toast, type Screen } from './screens';

export const homeScreen: Screen = {
  mount(c) {
    const card = el('main', 'card home');
    card.append(logo(), el('p', 'tagline', 'Bombas, bloques y amigos. De 2 a 5 jugadores.'));

    // Nickname
    const nickLabel = el('label', 'field');
    nickLabel.append(el('span', 'field-label', 'Tu nickname'));
    const nick = el('input', 'input');
    nick.maxLength = 12;
    nick.placeholder = 'Máx. 12 caracteres';
    nick.autocomplete = 'off';
    nick.value = draft.nickname;
    nickLabel.append(nick);

    // Código
    const codeLabel = el('label', 'field');
    codeLabel.append(el('span', 'field-label', 'Código de sala'));
    const code = el('input', 'input code-input');
    code.maxLength = 4;
    code.placeholder = 'ABCD';
    code.autocomplete = 'off';
    code.spellcheck = false;
    code.addEventListener('input', () => (code.value = code.value.toUpperCase().replace(/[^A-Z0-9]/g, '')));
    codeLabel.append(code);

    // Servidor (avanzado)
    const adv = el('details', 'advanced');
    adv.append(el('summary', '', 'Servidor'));
    const urlLabel = el('label', 'field');
    urlLabel.append(el('span', 'field-label', 'Dirección del servidor'));
    const url = el('input', 'input');
    url.value = draft.serverUrl;
    url.placeholder = 'ws://localhost:8080';
    url.autocomplete = 'off';
    url.spellcheck = false;
    urlLabel.append(url);
    adv.append(urlLabel);

    const error = el('p', 'form-error');
    error.setAttribute('role', 'alert');

    const busy = (on: boolean) => {
      createBtn.disabled = on;
      joinBtn.disabled = on;
      joinBtn.textContent = on ? 'Conectando…' : 'Unirse';
    };
    const sync = () => {
      draft.nickname = nick.value;
      draft.serverUrl = url.value;
    };
    const fail = (msg: string) => {
      error.textContent = msg;
      toast(msg);
    };

    const createBtn = button('Crear sala', 'btn-primary', () => {
      sync();
      const bad = checkNickname(draft.nickname);
      if (bad) return fail(bad);
      error.textContent = '';
      showScreen('create');
    });

    const joinBtn = button('Unirse', 'btn-secondary', async () => {
      sync();
      const bad = checkNickname(draft.nickname) ?? checkCode(code.value);
      if (bad) return fail(bad);
      error.textContent = '';
      busy(true);
      try {
        await enterRoom({ type: 'join_room', code: code.value.trim(), nickname: draft.nickname.trim() });
        // main.ts cambia de pantalla al recibir `joined`
      } catch (e) {
        busy(false);
        fail((e as Error).message);
      }
    });

    const joinRow = el('div', 'join-row');
    joinRow.append(codeLabel, joinBtn);

    for (const input of [nick, code]) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') (input === nick ? createBtn : joinBtn).click();
      });
    }

    card.append(nickLabel, createBtn, el('div', 'divider', 'o'), joinRow, error, adv);
    c.append(card);
    nick.focus();
  },
};
