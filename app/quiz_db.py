from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Tuple
import sqlite3, time

DB_PATH = Path(__file__).resolve().parent.parent / "quiz.sqlite3"

def _ensure_schema(conn: sqlite3.Connection):
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS results (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ts INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          username TEXT,
          topic TEXT NOT NULL,
          score INTEGER NOT NULL,
          total INTEGER NOT NULL
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_results_user ON results(user_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_results_topic ON results(topic)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_results_ts ON results(ts)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_results_username ON results(username)")

def _conn():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    _ensure_schema(conn)
    return conn

@dataclass
class Result:
    id: int; ts: int; user_id: int; username: Optional[str]
    topic: str; score: int; total: int

# ----------------------
# РЕЗУЛЬТАТЫ ТЕСТОВ
# ----------------------

def add_result(user_id:int, username:Optional[str], topic:str, score:int, total:int) -> int:
    with _conn() as c:
        cur = c.execute(
            "INSERT INTO results(ts,user_id,username,topic,score,total) VALUES (?,?,?,?,?,?)",
            (int(time.time()), user_id, username, topic, int(score), int(total))
        )
        return int(cur.lastrowid)

def get_stats(user_id:int) -> Tuple[int, float]:
    with _conn() as c:
        rows = c.execute(
            "SELECT score,total FROM results WHERE user_id=?",
            (user_id,)
        ).fetchall()
    if not rows:
        return 0, 0.0
    cnt = len(rows)
    avg10 = sum((float(s)/float(t))*10.0 for s, t in rows) / cnt
    return cnt, float(avg10)


def get_stats_full(user_id:int):
    with _conn() as c:
        rows = c.execute(
            "SELECT topic, score, total, ts FROM results WHERE user_id=? ORDER BY ts DESC",
            (user_id,)
        ).fetchall()
    if not rows:
        return {"count": 0, "avg": 0.0, "topics": []}
    count = len(rows)
    avg = sum((float(r[1])/float(r[2]))*10.0 for r in rows) / count
    last_map = {}
    agg_map = {}
    for topic, score, total, ts in rows:
        if topic not in last_map:
            last_map[topic] = {"score": score, "total": total, "ts": ts}
        a = agg_map.get(topic)
        val = (float(score)/float(total))*10.0
        if not a:
            agg_map[topic] = {"attempts": 1, "sum": val, "best": val}
        else:
            a["attempts"] += 1
            a["sum"] += val
            a["best"] = max(a["best"], val)
    topics = []
    for tp, a in agg_map.items():
        last = last_map.get(tp)
        topics.append({
            "topic": tp,
            "attempts": a["attempts"],
            "avg": a["sum"] / a["attempts"],
            "best": a["best"],
            "last_score": last["score"],
            "last_total": last["total"],
            "last_ts": last["ts"],
        })
    return {"count": count, "avg": float(avg), "topics": topics}
