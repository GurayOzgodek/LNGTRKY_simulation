import sqlite3
from typing import Dict, Any

DB_PATH = "lingo_stats.db"


def init_db():
    with sqlite3.connect(DB_PATH) as conn:
        c = conn.cursor()
        c.execute("""
            CREATE TABLE IF NOT EXISTS word_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_name TEXT,
                stage INTEGER,
                word_type TEXT,
                word_length INTEGER,
                first_letter TEXT,
                secret_word TEXT,
                solved INTEGER,
                attempts_used INTEGER,
                invalid_word_penalty INTEGER,
                time_spent_sec REAL,
                money_earned INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        conn.commit()


def log_word_performance(
    player_name: str, stage: int, word_type: str, word_length: int,
    first_letter: str, secret_word: str, solved: bool, attempts_used: int,
    invalid_penalty: bool, time_spent_sec: float, money_earned: int
):
    with sqlite3.connect(DB_PATH) as conn:
        c = conn.cursor()
        c.execute("""
            INSERT INTO word_logs (
                player_name, stage, word_type, word_length, first_letter,
                secret_word, solved, attempts_used, invalid_word_penalty,
                time_spent_sec, money_earned
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            player_name, stage, word_type, word_length, first_letter,
            secret_word, 1 if solved else 0, attempts_used,
            1 if invalid_penalty else 0, round(time_spent_sec, 2), money_earned
        ))
        conn.commit()


def get_player_stats(player_name: str) -> Dict[str, Any]:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        c = conn.cursor()

        c.execute("""
            SELECT 
                COUNT(*) as total_words,
                SUM(solved) as total_solved,
                ROUND(AVG(CASE WHEN solved=1 THEN attempts_used END), 2) as avg_attempts,
                ROUND(AVG(time_spent_sec), 2) as avg_time,
                SUM(invalid_word_penalty) as invalid_penalties,
                SUM(money_earned) as total_money
            FROM word_logs WHERE player_name = ?
        """, (player_name,))
        summary = dict(c.fetchone() or {})

        c.execute("""
            SELECT 
                stage,
                COUNT(*) as played,
                SUM(solved) as solved,
                ROUND(AVG(CASE WHEN solved=1 THEN attempts_used END), 2) as avg_attempts,
                SUM(money_earned) as money
            FROM word_logs WHERE player_name = ?
            GROUP BY stage ORDER BY stage
        """, (player_name,))
        by_stage = [dict(r) for r in c.fetchall()]

        c.execute("""
            SELECT 
                word_length,
                COUNT(*) as played,
                SUM(solved) as solved,
                ROUND(100.0 * SUM(solved) / COUNT(*), 1) as win_rate,
                ROUND(AVG(time_spent_sec), 1) as avg_time
            FROM word_logs WHERE player_name = ?
            GROUP BY word_length ORDER BY word_length
        """, (player_name,))
        by_length = [dict(r) for r in c.fetchall()]

        c.execute("""
            SELECT 
                first_letter,
                COUNT(*) as played,
                SUM(solved) as solved,
                ROUND(100.0 * SUM(solved) / COUNT(*), 1) as win_rate
            FROM word_logs WHERE player_name = ? AND word_type = 'normal'
            GROUP BY first_letter
            HAVING COUNT(*) >= 1
            ORDER BY win_rate ASC, played DESC LIMIT 6
        """, (player_name,))
        weak_letters = [dict(r) for r in c.fetchall()]

        c.execute("SELECT DISTINCT player_name FROM word_logs WHERE player_name IS NOT NULL AND player_name != '' ORDER BY player_name")
        all_players = [r[0] for r in c.fetchall()]
        if player_name and player_name not in all_players:
            all_players.insert(0, player_name)

        return {
            "player": player_name,
            "all_players": all_players,
            "summary": summary,
            "by_stage": by_stage,
            "by_length": by_length,
            "weak_letters": weak_letters
        }


def clear_player_stats(player_name: str = None, player_names: list = None):
    with sqlite3.connect(DB_PATH) as conn:
        c = conn.cursor()
        if player_names:
            placeholders = ",".join("?" for _ in player_names)
            c.execute(f"DELETE FROM word_logs WHERE player_name IN ({placeholders})", player_names)
        elif player_name and player_name != "ALL":
            c.execute("DELETE FROM word_logs WHERE player_name = ?", (player_name,))
        else:
            c.execute("DELETE FROM word_logs")
        conn.commit()

