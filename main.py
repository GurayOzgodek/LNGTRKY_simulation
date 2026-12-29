import asyncio
import time
import random
import socket
import os
from typing import Dict, List, Optional
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse
from word_engine import TurkishWordEngine, ALPHABET
from database import init_db, log_word_performance, get_player_stats, clear_player_stats

app = FastAPI(title="Lingo Türkiye Antrenman & Yarışma Simülatörü")
init_db()
engine = TurkishWordEngine("TDK_Sözlük_Kelime_Listesi.txt")

STAGE_SEQUENCE = [
    {"stage": 1, "mode": "coop", "type": "normal", "len": 4, "count": 3, "base_val": 1000, "desc": "1. Etap: 4 Harfli Kelimeler (Ortak Kasa)"},
    {"stage": 2, "mode": "coop", "type": "normal", "len": 5, "count": 3, "base_val": 2000, "first_bonus": 1000, "desc": "2. Etap: 5 Harfli Kelimeler (Ortak Kasa)"},
    {"stage": 3, "mode": "versus", "type": "normal", "len": 5, "count": 4, "base_val": 3000, "drop_wrong": 500, "desc": "3. Etap Düello: 5 Harfli Kelimeler (1v1)"},
    {"stage": 3, "mode": "versus", "type": "normal", "len": 6, "count": 4, "base_val": 3000, "drop_wrong": 500, "desc": "3. Etap Düello: 6 Harfli Kelimeler (1v1)"},
    {"stage": 4, "mode": "final", "type": "final", "len": 4, "count": 1, "base_val": 0, "desc": "4. Etap: BÜYÜK FİNAL (120 Saniye)"}
]


class GameState:
    def __init__(self):
        self.clients: List[Dict] = []
        self.player_names: Dict[int, str] = {1: "Oyuncu 1", 2: "Oyuncu 2"}
        self.play_tab: str = "competition"  # "competition" or "training"
        self.train_len: int = 5
        self.train_letter: str = "ALL"
        self.train_timer_mode: int = 0  # 0 = unlimited, 10 = 10s, 15 = 15s
        self.team_bank: int = 0
        self.player1_bank: int = 0
        self.player2_bank: int = 0
        self.final_base_pot: int = 0
        self.reset_game()

    def reset_game(self, target_step: int = 0):
        self.step_idx = target_step
        self.word_in_step = 0
        self.stage_3_streak = 0
        if target_step == 0:
            self.team_bank = 0
            self.player1_bank = 0
            self.player2_bank = 0
            self.active_turn = 1
        elif target_step < len(STAGE_SEQUENCE) and STAGE_SEQUENCE[target_step]["stage"] == 3:
            self.player1_bank = self.team_bank
            self.player2_bank = self.team_bank
            self.active_turn = 1
        elif target_step < len(STAGE_SEQUENCE) and STAGE_SEQUENCE[target_step]["stage"] == 4:
            self.final_base_pot = max(self.team_bank, self.player1_bank, self.player2_bank, 30000)
            self.team_bank = 0
            self.active_turn = 0
        self.secret_word = ""
        self.word_len = 4
        self.word_type = "normal"
        self.mode = "coop"
        self.guesses: List[Dict] = []
        self.current_input: str = ""
        self.typing_player: str = ""
        self.max_attempts = 5
        self.current_value = 1000
        self.word_start_time = time.time()
        self.starter_player: int = 1
        self.eliminated_seats: List[int] = []
        self.monopoly_player: Optional[int] = None
        self.turn_time_left: int = 10
        self.puzzle_revealed: List[int] = [0]
        self.puzzle_paused_by: Optional[int] = None
        self.final_time_left: int = 120
        self.final_Await_7_decision: bool = False
        self.final_7_active: bool = False
        self.game_over: bool = False
        self.is_paused: bool = False
        self.is_stopped: bool = False

        # 3-Second Transition State
        self.transition_active: bool = False
        self.transition_countdown: int = 0
        self.transition_outcome: str = "solved"
        self.transition_title: str = ""
        self.transition_subtitle: str = ""
        self.transition_secret: str = ""
        self.transition_earned: int = 0

        self.status_message = "Oyun başladı! İlk harf açık."


state = GameState()
timer_task: Optional[asyncio.Task] = None


def setup_new_word():
    state.transition_active = False
    state.transition_countdown = 0

    if state.play_tab == "training":
        state.word_len = state.train_len
        state.word_type = "normal"
        state.mode = "coop"
        state.secret_word = engine.pick_random_word(state.train_len, state.train_letter)
        state.guesses = []
        state.eliminated_seats = []
        state.current_input = state.secret_word[0] if state.secret_word else ""
        state.typing_player = ""
        state.max_attempts = 5
        state.current_value = state.train_len * 500
        state.puzzle_revealed = [0]
        state.puzzle_paused_by = None
        state.active_turn = 0
        state.turn_time_left = state.train_timer_mode if state.train_timer_mode > 0 else 10
        state.word_start_time = time.time()
        openers = [w for w, _ in engine.optimal_openers.get((state.word_len, state.secret_word[0]), [])[:3]]
        combo_str = f" · 3'lü Açılış: {' • '.join(openers)}" if openers else ""
        state.status_message = f"Antrenman Modu ({state.word_len} Harf){combo_str}"
        return

    if state.step_idx >= len(STAGE_SEQUENCE):
        state.game_over = True
        state.status_message = f"YARIŞMA TAMAMLANDI! Toplam Kasa: {state.team_bank} TL"
        return

    cfg = STAGE_SEQUENCE[state.step_idx]
    state.mode = cfg["mode"]
    state.word_type = cfg["type"]
    state.word_start_time = time.time()
    state.guesses = []
    state.eliminated_seats = []
    state.monopoly_player = None
    state.puzzle_paused_by = None

    if state.mode == "final":
        if not state.final_7_active and state.word_in_step == 0 and state.word_len < 4:
            state.word_len = 4
        state.secret_word = engine.pick_random_word(state.word_len)
        state.current_input = state.secret_word[0] if state.secret_word else ""
        state.typing_player = ""
        state.max_attempts = 5
        state.active_turn = 0
        state.status_message = f"4. Etap Büyük Final · {state.word_len} Harfli Kelime (Beraber Yarışma)"
        return

    state.word_len = cfg["len"]
    state.secret_word = engine.pick_random_word(state.word_len)
    state.current_input = state.secret_word[0] if state.secret_word else ""
    state.typing_player = ""
    state.current_value = cfg["base_val"]
    state.max_attempts = 5

    if state.mode == "coop":
        state.active_turn = 0
        state.turn_time_left = 10
    elif state.mode == "versus":
        if state.active_turn not in (1, 2):
            state.active_turn = 1
        state.turn_time_left = 10

    q_num = (4 if state.step_idx == 3 else 0) + state.word_in_step + 1
    if state.mode == "versus":
        state.status_message = f"{cfg['desc']} · Soru {q_num}/8 · Sıra: {state.active_turn}. Oyuncu ({state.player_names.get(state.active_turn, f'Oyuncu {state.active_turn}')})"
    else:
        state.status_message = f"{cfg['desc']} · Kelime {state.word_in_step + 1}/{cfg['count']} · İlk harf: {state.secret_word[0]}"


def start_word_transition(outcome: str, title: str, subtitle: str, earned: int):
    state.transition_active = True
    state.transition_countdown = 3
    state.transition_outcome = outcome
    state.transition_title = title
    state.transition_subtitle = subtitle
    state.transition_secret = state.secret_word
    state.transition_earned = earned


def advance_progression(solved: bool, player_id: int, invalid_penalty: bool = False, invalid_reason: str = ""):
    elapsed = time.time() - state.word_start_time
    p_name = state.player_names.get(player_id, f"Oyuncu {player_id}")
    earned = 0

    if state.play_tab == "training":
        earned = state.current_value if solved else 0
        log_word_performance(
            p_name, 0, state.word_type, state.word_len,
            state.secret_word[0], state.secret_word, solved,
            len(state.guesses), invalid_penalty, elapsed, earned
        )
        if solved:
            start_word_transition("solved", f"DOĞRU BİLİNDİ! ({p_name})", f"{len(state.guesses)}. tahminde doğru kelimeyi buldunuz.", earned)
        elif invalid_penalty:
            start_word_transition("invalid_red", f"KURAL İHLALİ: {invalid_reason}!", "Tüm harfler kırmızı yandı ve kelime geçti.", 0)
        else:
            start_word_transition("failed", "KELİME KAÇIRILDI!", "Tahmin hakları veya süre sona erdi.", 0)
        return

    cfg = STAGE_SEQUENCE[state.step_idx]
    if state.mode == "final":
        base_pot = state.final_base_pot if state.final_base_pot > 0 else 30000
        if solved:
            if state.word_len == 4:
                earned = base_pot // 2
                state.team_bank = earned
                log_word_performance(p_name, 4, "normal", 4, state.secret_word[0], state.secret_word, True, len(state.guesses), False, elapsed, earned)
                state.word_len = 5
                start_word_transition("solved", f"4 HARFLİ BİLİNDİ! ({p_name})", f"Kasa: {state.team_bank} TL (1/2 Kasa). Şimdi 5 harfli kelimeye geçiliyor.", earned)
                return
            elif state.word_len == 5:
                earned = base_pot - state.team_bank
                state.team_bank = base_pot
                log_word_performance(p_name, 4, "normal", 5, state.secret_word[0], state.secret_word, True, len(state.guesses), False, elapsed, earned)
                state.word_len = 6
                start_word_transition("solved", f"5 HARFLİ BİLİNDİ! ({p_name})", f"Kasa: {state.team_bank} TL (1x Tam Kasa). Şimdi 6 harfli kelimeye geçiliyor.", earned)
                return
            elif state.word_len == 6:
                earned = base_pot * 2 - state.team_bank
                state.team_bank = base_pot * 2
                log_word_performance(p_name, 4, "normal", 6, state.secret_word[0], state.secret_word, True, len(state.guesses), False, elapsed, earned)
                state.word_len = 7
                state.final_7_active = True
                start_word_transition("solved", f"6 HARFLİ BİLİNDİ! ({p_name})", f"Kasa ikiye katlandı: {state.team_bank} TL (2x Kasa)! Şimdi 7 harfli kelimeye geçiliyor.", earned)
                return
            elif state.word_len == 7:
                earned = 250000
                state.team_bank += earned
                log_word_performance(p_name, 4, "normal", 7, state.secret_word[0], state.secret_word, True, len(state.guesses), False, elapsed, earned)
                state.game_over = True
                state.status_message = f"MUHTEŞEM! 7 Harfli kelimeyi bildiniz! Toplam Kasa: {state.team_bank} TL"
                return
        else:
            outcome = "invalid_red" if invalid_penalty else "failed"
            title = f"KURAL İHLALİ: {invalid_reason}!" if invalid_penalty else f"{state.word_len} HARFLİ KELİME KAÇTI!"
            start_word_transition(outcome, title, f"Aynı uzunlukta ({state.word_len} harf) yeni final kelimesi geliyor.", 0)
            return

    if solved:
        earned = state.current_value
        if cfg["stage"] == 2 and state.word_type == "normal" and len(state.guesses) == 1:
            earned += cfg.get("first_bonus", 1000)
        if cfg["stage"] == 1 and state.word_type == "normal":
            state.stage_3_streak += 1
            if state.stage_3_streak == 3:
                earned += 1000

        if cfg["mode"] == "versus":
            if player_id == 1:
                state.player1_bank += earned
            else:
                state.player2_bank += earned
            state.active_turn = player_id
            title = f"DOĞRU TAHMİN! ({p_name} - {player_id}. Oyuncu)"
        else:
            state.team_bank += earned
            title = f"DOĞRU TAHMİN! ({p_name})"

        sub = f"{len(state.guesses)}. denemede doğru cevap bulundu."
        outcome = "solved"
    else:
        if cfg["mode"] == "versus":
            state.active_turn = 2 if state.active_turn == 1 else 1
        outcome = "invalid_red" if invalid_penalty else "failed"
        title = f"KURAL İHLALİ: {invalid_reason} — TÜM HARFLER KIRMIZI!" if invalid_penalty else "KELİME BİLİNEMEDİ!"
        sub = "Sözlükte olmayan veya boyu uyuşmayan cevap nedeniyle kelime geçti." if invalid_penalty else "Tahmin hakkı veya süre doldu."

    log_word_performance(
        p_name, cfg["stage"], state.word_type, state.word_len,
        state.secret_word[0], state.secret_word, solved,
        len(state.guesses), invalid_penalty, elapsed, earned
    )

    prev_stage = cfg["stage"]
    state.word_in_step += 1
    if state.word_in_step >= cfg["count"]:
        state.step_idx += 1
        state.word_in_step = 0

    next_stage = STAGE_SEQUENCE[state.step_idx]["stage"] if state.step_idx < len(STAGE_SEQUENCE) else 99
    if prev_stage != 3 and next_stage == 3:
        state.player1_bank = state.team_bank
        state.player2_bank = state.team_bank
        state.active_turn = 1
        sub += f" 3. Etap Düello Başlıyor! Her iki yarışmacının kasası da {state.team_bank} TL olarak ayrıldı."
    elif prev_stage == 3 and next_stage == 4:
        merged_bank = max(state.player1_bank, state.player2_bank)
        state.final_base_pot = merged_bank if merged_bank > 0 else 30000
        state.team_bank = 0
        state.word_len = 4
        state.final_time_left = 120
        sub += f" 3. Etap Bitti! Hedef Kasa: {state.final_base_pot} TL. Finalde kasa 0 TL'den başlar; bildikçe 1/2, 1, 2 katına çıkar!"

    start_word_transition(outcome, title, sub, earned)


async def broadcast_state():
    cfg = STAGE_SEQUENCE[state.step_idx] if state.step_idx < len(STAGE_SEQUENCE) else {"stage": 4, "desc": "Oyun Bitti"}
    stage3_q_num = (4 if state.step_idx == 3 else 0) + state.word_in_step + 1

    active_seats = sorted({c["seat"] for c in state.clients})
    connected_players = [{"seat": s, "name": state.player_names.get(s, f"Oyuncu {s}")} for s in active_seats]

    payload = {
        "type": "state",
        "play_tab": state.play_tab,
        "train_len": state.train_len,
        "train_letter": state.train_letter,
        "train_timer_mode": state.train_timer_mode,
        "stage": cfg["stage"],
        "step_idx": state.step_idx,
        "word_in_step": state.word_in_step,
        "stage3_question_num": stage3_q_num,
        "stage_desc": f"Antrenman Modu ({state.word_len} Harf)" if state.play_tab == "training" else cfg["desc"],
        "mode": state.mode,
        "word_type": state.word_type,
        "word_len": state.word_len,
        "first_letter": state.secret_word[0] if state.secret_word else "",
        "guesses": state.guesses,
        "current_input": state.current_input,
        "typing_player": state.typing_player,
        "max_attempts": state.max_attempts,
        "current_value": state.current_value,
        "team_bank": state.team_bank,
        "player1_bank": state.player1_bank,
        "player2_bank": state.player2_bank,
        "final_base_pot": state.final_base_pot,
        "active_turn": state.active_turn,
        "eliminated_seats": state.eliminated_seats,
        "turn_time_left": state.turn_time_left,
        "final_time_left": state.final_time_left,
        "final_await_7": state.final_Await_7_decision,
        "final_7_active": state.final_7_active,
        "game_over": state.game_over,
        "is_paused": state.is_paused,
        "is_stopped": state.is_stopped,
        "transition": {
            "active": state.transition_active,
            "countdown": state.transition_countdown,
            "outcome": state.transition_outcome,
            "title": state.transition_title,
            "subtitle": state.transition_subtitle,
            "secret_word": state.transition_secret,
            "earned": state.transition_earned,
        },
        "status_message": state.status_message,
        "players": state.player_names,
        "connected_players": connected_players
    }
    alive_clients = []
    for c in list(state.clients):
        try:
            await c["ws"].send_json(payload)
            alive_clients.append(c)
        except Exception:
            pass
    state.clients = alive_clients


async def game_loop():
    while True:
        await asyncio.sleep(1)
        if state.game_over or state.is_paused or state.is_stopped or not state.clients:
            continue

        # 3-Second Transition Countdown Between Words
        if state.transition_active:
            state.transition_countdown -= 1
            if state.transition_countdown <= 0:
                setup_new_word()
            await broadcast_state()
            continue

        # Training Mode Unlimited Timer
        if state.play_tab == "training" and state.train_timer_mode == 0:
            continue

        if state.mode == "final" and state.play_tab == "competition":
            if not state.final_Await_7_decision:
                state.final_time_left -= 1
                if state.final_time_left <= 0:
                    state.game_over = True
                await broadcast_state()
            continue

        state.turn_time_left -= 1
        if state.turn_time_left <= 0:
            active_pid = state.active_turn if state.active_turn in (1, 2) else 1
            actor_name = state.player_names.get(active_pid, f"Oyuncu {active_pid}")
            state.guesses.append({"word": "-" * state.word_len, "colors": ["red"] * state.word_len, "by": active_pid, "player_name": actor_name})
            if state.mode == "versus" and state.play_tab == "competition":
                if active_pid not in state.eliminated_seats:
                    state.eliminated_seats.append(active_pid)
                other_pid = 2 if active_pid == 1 else 1
                if other_pid in state.eliminated_seats or len(state.guesses) >= state.max_attempts:
                    advance_progression(False, active_pid, True, "Süre Doldu")
                else:
                    cfg = STAGE_SEQUENCE[state.step_idx]
                    state.current_value = max(500, state.current_value - cfg.get("drop_wrong", 500))
                    state.active_turn = other_pid
                    state.current_input = state.secret_word[0] if state.secret_word else ""
                    state.typing_player = ""
                    state.turn_time_left = 10
                    state.status_message = f"{actor_name} süreyi kaçırdı ve bu kelime için tahmin hakkını kaybetti! Sıra {other_pid}. Oyuncuya ({state.player_names.get(other_pid, f'Oyuncu {other_pid}')}) geçti!"
            else:
                advance_progression(False, active_pid, True, "Süre Doldu")
        await broadcast_state()


@app.on_event("startup")
async def startup_event():
    global timer_task
    setup_new_word()
    timer_task = asyncio.create_task(game_loop())


@app.get("/api/coach")
async def ask_coach():
    if not state.secret_word:
        return {}
    first_char = state.secret_word[0]
    length = state.word_len
    history = [(g["word"], g["colors"]) for g in state.guesses if "red" not in g["colors"] and "-" not in g["word"] and "!" not in g["word"] and len(g["word"]) == length]
    advice = engine.get_coach_advice(length, first_char, history)
    return {
        "length": length,
        "first_letter": first_char,
        "top_3_openers_for_combo": advice["top_3_openers"],
        "vowel_openers": advice["vowel_openers"],
        "opener_details": advice["opener_details"],
        "remaining_possibilities": advice["remaining_count"],
        "best_3_next_moves": advice["optimal_suggestions"]
    }


@app.get("/api/openers/{length}")
async def get_opener_matrix(length: int):
    matrix = {ch: engine.opener_details.get((length, ch), {}) for ch in ALPHABET if engine.opener_details.get((length, ch), {}).get("words")}
    return {"length": length, "matrix": matrix}


@app.get("/api/stats/{player_name}")
async def player_statistics(player_name: str):
    return get_player_stats(player_name)


@app.post("/api/stats/clear")
async def clear_stats_endpoint(payload: Dict[str, Any] = None):
    p_names = (payload or {}).get("playerNames")
    p_name = (payload or {}).get("playerName")
    all_clear = (payload or {}).get("all")
    if all_clear:
        clear_player_stats(None, None)
    elif p_names:
        clear_player_stats(None, p_names)
    else:
        clear_player_stats(p_name, None)
    return {"ok": True}


@app.get("/api/seats")
async def get_occupied_seats():
    active_seats = {c["seat"] for c in state.clients}
    return {
        "seat1": state.player_names.get(1) if 1 in active_seats else None,
        "seat2": state.player_names.get(2) if 2 in active_seats else None,
    }


@app.get("/api/network-info")
async def get_network_info():
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ips.append(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    return {"port": 8000, "local_ips": ips}


@app.websocket("/ws/{player_id}")
async def websocket_endpoint(websocket: WebSocket, player_id: int, name: str = "Oyuncu"):
    await websocket.accept()
    seat_id = 2 if player_id == 2 else 1
    clean_name = name.strip() or f"Oyuncu {seat_id}"
    state.clients.append({"ws": websocket, "seat": seat_id})
    state.player_names[seat_id] = clean_name
    await broadcast_state()
    try:
        while True:
            data = await websocket.receive_json()
            action = data.get("action")

            if action == "reset_game":
                target_step = int(data.get("step_idx", 0))
                state.reset_game(target_step)
                setup_new_word()
                await broadcast_state()

            elif action == "input_change":
                if not state.transition_active and not state.is_paused and not state.is_stopped and not state.game_over:
                    if state.play_tab == "competition" and state.mode == "versus" and (player_id != state.active_turn or player_id in state.eliminated_seats):
                        continue
                    raw_in = engine.normalize_tr(data.get("input", ""))[:state.word_len]
                    state.current_input = raw_in if raw_in else (state.secret_word[0] if state.secret_word else "")
                    state.typing_player = state.player_names.get(player_id, f"Oyuncu {player_id}")
                    await broadcast_state()

            elif action == "pause_toggle":
                state.is_paused = not state.is_paused
                await broadcast_state()

            elif action == "stop_game":
                state.is_stopped = True
                state.transition_active = False
                state.status_message = f"Yarışma durduruldu. Kasa: {state.team_bank} TL"
                await broadcast_state()

            elif action == "skip_transition":
                if state.transition_active:
                    setup_new_word()
                    await broadcast_state()

            elif action == "set_tab":
                tab = data.get("tab", "competition")
                if tab in ("competition", "training"):
                    state.play_tab = tab
                    state.is_paused = False
                    state.is_stopped = False
                    if tab == "training":
                        if "len" in data:
                            state.train_len = int(data["len"])
                        if "letter" in data:
                            state.train_letter = str(data["letter"])
                        if "timer" in data:
                            state.train_timer_mode = int(data["timer"])
                    setup_new_word()
                    await broadcast_state()

            elif action == "guess":
                if state.transition_active or state.is_paused or state.is_stopped or state.game_over:
                    continue
                if state.play_tab == "competition" and state.mode == "versus" and (player_id != state.active_turn or player_id in state.eliminated_seats):
                    continue

                guess = engine.normalize_tr(data.get("word", ""))
                actor_name = state.player_names.get(player_id, f"Oyuncu {player_id}")
                state.typing_player = ""

                if len(guess) != state.word_len or not engine.is_in_dictionary(guess):
                    reason = "Boyut Uyuşmuyor" if len(guess) != state.word_len else "TDK Sözlüğünde Yok"
                    padded = guess.ljust(state.word_len, "!")[:state.word_len]
                    state.guesses.append({"word": padded, "colors": ["red"] * state.word_len, "by": player_id, "player_name": actor_name})
                    if state.play_tab == "competition" and state.mode == "versus":
                        if player_id not in state.eliminated_seats:
                            state.eliminated_seats.append(player_id)
                        other_pid = 2 if player_id == 1 else 1
                        if other_pid in state.eliminated_seats or len(state.guesses) >= state.max_attempts:
                            state.current_input = ""
                            advance_progression(False, player_id, True, reason)
                        else:
                            cfg = STAGE_SEQUENCE[state.step_idx]
                            state.current_value = max(500, state.current_value - cfg.get("drop_wrong", 500))
                            state.active_turn = other_pid
                            state.current_input = state.secret_word[0] if state.secret_word else ""
                            state.turn_time_left = 10
                            state.status_message = f"{reason} ({actor_name}) — Bu kelime için tahmin hakkı kaybedildi! Sıra {other_pid}. Oyuncuya geçti!"
                        await broadcast_state()
                        continue

                    state.current_input = ""
                    advance_progression(False, player_id, True, reason)
                    await broadcast_state()
                    continue

                colors = engine.evaluate_guess(state.secret_word, guess)
                state.guesses.append({"word": guess, "colors": colors, "by": player_id, "player_name": actor_name})
                state.current_input = state.secret_word[0] if state.secret_word else ""
                if guess == state.secret_word:
                    advance_progression(True, player_id, False)
                else:
                    if state.mode == "versus" and state.play_tab == "competition":
                        if player_id not in state.eliminated_seats:
                            state.eliminated_seats.append(player_id)
                        other_pid = 2 if player_id == 1 else 1
                        if other_pid in state.eliminated_seats or len(state.guesses) >= state.max_attempts:
                            advance_progression(False, player_id, False)
                        else:
                            cfg = STAGE_SEQUENCE[state.step_idx]
                            state.current_value = max(500, state.current_value - cfg.get("drop_wrong", 500))
                            state.active_turn = other_pid
                            state.turn_time_left = 10
                            state.status_message = f"{actor_name} yanlış tahmin yaptı ve bu kelime için tahmin hakkını kaybetti! Sıra {other_pid}. Oyuncuya ({state.player_names.get(other_pid, f'Oyuncu {other_pid}')}) geçti."
                    elif len(state.guesses) >= state.max_attempts:
                        advance_progression(False, player_id, False)
                    else:
                        state.turn_time_left = state.train_timer_mode if (state.play_tab == "training" and state.train_timer_mode > 0) else 10
                await broadcast_state()

            elif action == "pass_word":
                if state.mode == "final" and len(state.guesses) >= 1 and not state.transition_active:
                    setup_new_word()
                    await broadcast_state()

            elif action == "final_7_decision":
                if state.final_Await_7_decision:
                    accept = data.get("accept", False)
                    state.final_Await_7_decision = False
                    if accept:
                        state.final_7_active = True
                        state.word_len = 7
                        setup_new_word()
                    else:
                        state.game_over = True
                    await broadcast_state()
    except WebSocketDisconnect:
        state.clients = [c for c in state.clients if c["ws"] != websocket]
        await broadcast_state()


@app.get("/")
async def get_index():
    html_file = "lingo_index.html" if os.path.exists("lingo_index.html") else "index.html"
    with open(html_file, "r", encoding="utf-8") as f:
        return HTMLResponse(f.read())
