"""Stateless relay between the Fuel PWA and Garmin Connect.

- Stores nothing. Garmin tokens live on the phone and arrive with every request;
  if Garmin rotates them during the call, the new tokens are returned so the app can save them.
- Every request must carry `Authorization: Bearer <APP_SECRET>` and come from an allowed origin.
- FAKE_GARMIN=1 serves generated data, for local testing without a Garmin account.
"""

from __future__ import annotations

import base64
import datetime as dt
import hmac
import logging
import os
import random
from typing import Any

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

log = logging.getLogger("relay")

APP_SECRET = os.environ.get("APP_SECRET", "")
ORIGINS = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()]
FAKE = os.environ.get("FAKE_GARMIN") == "1"
MAX_DAYS = 45
DETAIL_DAYS = 7  # HRV and sleep only for the last week, to keep the call count low

if not APP_SECRET:
    raise RuntimeError("APP_SECRET is not set")

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS,
    allow_methods=["POST", "GET"],
    allow_headers=["authorization", "content-type"],
    max_age=86400,
)

RUN_KEYS = ("running", "treadmill_running", "trail_running", "track_running", "indoor_running", "virtual_run", "ultra_run")
WALK_KEYS = ("walking", "hiking", "casual_walking", "speed_walking")


class SyncBody(BaseModel):
    tokens: str = ""
    start: dt.date = Field(alias="from")
    to: dt.date


class WeightBody(BaseModel):
    tokens: str = ""
    date: dt.date
    kg: float = Field(gt=20, lt=300)


def check_auth(authorization: str | None) -> None:
    if not authorization or not hmac.compare_digest(authorization, f"Bearer {APP_SECRET}"):
        raise HTTPException(401, "bad_secret")


def garmin_client(tokens_b64: str):
    from garminconnect import Garmin  # imported lazily so FAKE mode needs no network

    try:
        tokens = base64.b64decode(tokens_b64).decode()
    except Exception:
        raise HTTPException(400, "bad_tokens")
    g = Garmin()
    try:
        g.login(tokens)
    except Exception as e:  # expired / revoked tokens, or Garmin refusing the login
        log.warning("garmin login failed: %s", type(e).__name__)
        raise HTTPException(401, "garmin_auth")
    return g, tokens


def rotated(g, old: str) -> str | None:
    new = g.client.dumps()
    return base64.b64encode(new.encode()).decode() if new != old else None


def safe(fn, *args) -> Any:
    try:
        return fn(*args)
    except Exception as e:
        log.info("%s failed: %s", getattr(fn, "__name__", fn), type(e).__name__)
        return None


def num(v: Any) -> float | None:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def norm_day(date: dt.date, s: dict, hrv: dict | None, sleep: dict | None) -> dict:
    sleep_s = ((sleep or {}).get("dailySleepDTO") or {}).get("sleepTimeSeconds")
    return {
        "date": date.isoformat(),
        "bmrKcal": num(s.get("bmrKilocalories")),
        "activeKcal": num(s.get("activeKilocalories")),
        "totalKcal": num(s.get("totalKilocalories")),
        "steps": num(s.get("totalSteps")),
        "restingHr": num(s.get("restingHeartRate")),
        "bodyBattery": num(s.get("bodyBatteryMostRecentValue")),
        "hrv": num(((hrv or {}).get("hrvSummary") or {}).get("lastNightAvg")),
        "sleepMin": round(sleep_s / 60) if num(sleep_s) else None,
    }


def kind(type_key: str) -> str:
    if type_key in RUN_KEYS or "run" in type_key:
        return "run"
    if type_key in WALK_KEYS:
        return "walk"
    if "strength" in type_key:
        return "strength"
    return "cross"


def norm_activity(a: dict) -> dict:
    type_key = ((a.get("activityType") or {}).get("typeKey")) or "other"
    kcal = num(a.get("calories"))
    bmr = num(a.get("bmrCalories"))
    zones = [num(a.get(f"hrTimeInZone_{i}")) for i in range(1, 6)]
    start = str(a.get("startTimeLocal") or "")
    return {
        "id": a.get("activityId"),
        "date": start[:10],
        "time": start[11:16] or None,
        "name": a.get("activityName"),
        "typeKey": type_key,
        "kind": kind(type_key),
        "durationMin": round(num(a.get("duration")) / 60, 1) if num(a.get("duration")) else None,
        "distanceKm": round(num(a.get("distance")) / 1000, 2) if num(a.get("distance")) else None,
        "avgHr": num(a.get("averageHR")),
        "kcal": kcal,
        "activeKcal": (kcal - bmr) if kcal is not None and bmr is not None else kcal,
        "aerobicTE": num(a.get("aerobicTrainingEffect")),
        "anaerobicTE": num(a.get("anaerobicTrainingEffect")),
        "trainingLoad": num(a.get("activityTrainingLoad")),
        "sweatMl": num(a.get("waterEstimated")),
        "zoneMin": [round(z / 60, 1) if z is not None else None for z in zones] if any(z is not None for z in zones) else None,
    }


@app.get("/health")
def health() -> dict:
    return {"ok": True, "fake": FAKE}


@app.post("/sync")
def sync(body: SyncBody, authorization: str | None = Header(None)) -> dict:
    check_auth(authorization)
    start = max(body.start, body.to - dt.timedelta(days=MAX_DAYS))
    if start > body.to:
        raise HTTPException(400, "bad_range")
    dates = [start + dt.timedelta(days=i) for i in range((body.to - start).days + 1)]

    if FAKE:
        return fake_sync(dates)

    g, old = garmin_client(body.tokens)
    days = []
    for d in dates:
        iso = d.isoformat()
        summary = safe(g.get_user_summary, iso) or {}
        recent = (body.to - d).days < DETAIL_DAYS
        hrv = safe(g.get_hrv_data, iso) if recent else None
        sleep = safe(g.get_sleep_data, iso) if recent else None
        days.append(norm_day(d, summary, hrv, sleep))
    raw = safe(g.get_activities_by_date, start.isoformat(), body.to.isoformat()) or []
    activities = [norm_activity(a) for a in raw if a.get("activityId")]
    return {"days": days, "activities": activities, "tokens": rotated(g, old)}


@app.post("/weight")
def weight(body: WeightBody, authorization: str | None = Header(None)) -> dict:
    check_auth(authorization)
    if FAKE:
        return {"ok": True, "tokens": None}
    g, old = garmin_client(body.tokens)
    res = safe(g.add_weigh_in, round(body.kg, 2), "kg", f"{body.date.isoformat()}T08:00:00")
    if res is None:
        raise HTTPException(502, "garmin_weight_failed")
    return {"ok": True, "tokens": rotated(g, old)}


def fake_sync(dates: list[dt.date]) -> dict:
    """Plausible data for a ~60 kg runner: 4 runs a week."""
    days, acts = [], []
    for d in dates:
        rnd = random.Random(d.toordinal())
        run = d.weekday() in (0, 2, 4, 6)  # Mon, Wed, Fri, Sun
        act_kcal = 0.0
        if run:
            long = d.weekday() == 4
            hard = d.weekday() == 2
            dur = rnd.uniform(95, 115) if long else rnd.uniform(50, 70)
            km = dur / (6.4 if long else 5.8 if hard else 6.3)
            kcal = round(km * 60 * rnd.uniform(0.95, 1.05))
            bmr = round(1320 / 1440 * dur)
            zones = [dur * 0.1, dur * 0.55, dur * 0.2, dur * 0.1, dur * 0.05] if hard else [dur * 0.15, dur * 0.75, dur * 0.1, 0, 0]
            acts.append({
                "id": d.toordinal() * 10, "date": d.isoformat(), "time": "18:05", "name": "ריצה",
                "typeKey": "running", "kind": "run", "durationMin": round(dur, 1), "distanceKm": round(km, 2),
                "avgHr": 158 if hard else 142, "kcal": kcal, "activeKcal": kcal - bmr,
                "aerobicTE": 3.8 if (hard or long) else 2.7, "anaerobicTE": 2.9 if hard else 0.6,
                "trainingLoad": 160 if hard else 140 if long else 70, "sweatMl": round(dur * 12),
                "zoneMin": [round(z, 1) for z in zones],
            })
            act_kcal = kcal - bmr
        days.append({
            "date": d.isoformat(), "bmrKcal": 1320.0, "activeKcal": round(rnd.uniform(330, 450) + act_kcal),
            "totalKcal": None, "steps": round(rnd.uniform(7000, 11000)), "restingHr": 52.0,
            "bodyBattery": 60.0, "hrv": 58.0, "sleepMin": 440,
        })
    return {"days": days, "activities": acts, "tokens": None}
