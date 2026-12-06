#!/usr/bin/env python3
"""Fetch Cursor plan usage + billing cycle end (same APIs as /usage).

On Windows, can read the DPAPI auth blob at %APPDATA%/Cursor/auth.dpapi.
On any OS, also checks CURSOR_ACCESS_TOKEN and Cursor auth.json locations.
Prints one JSON object to stdout. Never prints the access token.
"""

from __future__ import annotations

import base64
import json
import os
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone


def dpapi_unprotect(raw: bytes) -> bytes:
    import ctypes
    import ctypes.wintypes as w

    class DATA_BLOB(ctypes.Structure):
        _fields_ = [("cbData", w.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    blob_in = DATA_BLOB(len(raw), ctypes.create_string_buffer(raw, len(raw)))
    blob_out = DATA_BLOB()
    if not ctypes.windll.crypt32.CryptUnprotectData(
        ctypes.byref(blob_in), None, None, None, None, 0, ctypes.byref(blob_out)
    ):
        raise OSError("CryptUnprotectData failed")
    try:
        return ctypes.string_at(blob_out.pbData, blob_out.cbData)
    finally:
        ctypes.windll.kernel32.LocalFree(blob_out.pbData)


def auth_json_candidates() -> list[str]:
    home = os.path.expanduser("~")
    config_home = os.environ.get("XDG_CONFIG_HOME", os.path.join(home, ".config"))
    paths = [
        os.path.join(home, ".cursor", "auth.json"),
        os.path.join(config_home, "cursor", "auth.json"),
    ]
    if sys.platform == "darwin":
        paths.append(
            os.path.join(home, "Library", "Application Support", "Cursor", "auth.json")
        )
    elif sys.platform == "win32":
        appdata = os.environ.get("APPDATA", "")
        localappdata = os.environ.get("LOCALAPPDATA", "")
        if appdata:
            paths.append(os.path.join(appdata, "Cursor", "auth.json"))
        if localappdata:
            paths.append(os.path.join(localappdata, "Cursor", "auth.json"))
    return paths


def access_token() -> str:
    env = os.environ.get("CURSOR_ACCESS_TOKEN", "").strip()
    if env:
        return env

    for path in auth_json_candidates():
        try:
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)
        except (OSError, json.JSONDecodeError):
            continue
        token = data.get("accessToken") if isinstance(data, dict) else None
        if isinstance(token, str) and token.strip() and not token.startswith("cursor-safe-storage:"):
            return token.strip()

    if sys.platform == "win32":
        auth_dpapi = os.path.join(os.environ.get("APPDATA", ""), "Cursor", "auth.dpapi")
        if not os.path.isfile(auth_dpapi):
            raise RuntimeError("missing Cursor auth")
        with open(auth_dpapi, encoding="utf-8") as handle:
            meta = json.load(handle)
        blob = meta.get("dpapi") if isinstance(meta, dict) else None
        if not isinstance(blob, str) or not blob:
            raise RuntimeError("invalid auth.dpapi")
        plain = dpapi_unprotect(base64.b64decode(blob))
        data = json.loads(plain.decode("utf-8"))
        token = data.get("accessToken") if isinstance(data, dict) else None
        if not isinstance(token, str) or not token.strip():
            raise RuntimeError("no accessToken in auth.dpapi")
        return token.strip()

    raise RuntimeError("missing Cursor auth")


def rpc(token: str, method: str):
    req = urllib.request.Request(
        f"https://api2.cursor.sh/aiserver.v1.DashboardService/{method}",
        data=b"{}",
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Connect-Protocol-Version": "1",
            "User-Agent": "connect-es/1.6.1",
        },
    )
    with urllib.request.urlopen(req, timeout=5) as response:
        return json.load(response)


def main() -> int:
    try:
        token = access_token()
        with ThreadPoolExecutor(max_workers=2) as pool:
            usage_f = pool.submit(rpc, token, "GetCurrentPeriodUsage")
            plan_f = pool.submit(rpc, token, "GetPlanInfo")
            usage = usage_f.result()
            plan = plan_f.result()
    except (OSError, RuntimeError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        json.dump({"ok": False, "error": type(exc).__name__}, sys.stdout, separators=(",", ":"))
        sys.stdout.write("\n")
        return 1

    plan_info = (plan or {}).get("planInfo") or {}
    plan_usage = (usage or {}).get("planUsage") or {}
    cycle_end = (usage or {}).get("billingCycleEnd") or plan_info.get("billingCycleEnd")
    days_left = None
    reset_iso = None
    reset_local = None
    if cycle_end:
        try:
            when = datetime.fromtimestamp(int(cycle_end) / 1000, timezone.utc).astimezone()
            now = datetime.now().astimezone()
            days_left = (when.date() - now.date()).days
            reset_iso = when.isoformat()
            reset_local = when.strftime("%Y-%m-%d")
        except (TypeError, ValueError, OSError, OverflowError):
            pass

    # Auto + Composer share one pool (autoPercentUsed). Named models use apiPercentUsed.
    spend = plan_usage.get("totalSpend")
    limit = plan_usage.get("limit")
    spend_pct = None
    try:
        if spend is not None and limit not in (None, 0):
            spend_pct = 100.0 * float(spend) / float(limit)
    except (TypeError, ValueError, ZeroDivisionError):
        spend_pct = None

    out = {
        "ok": True,
        "plan": plan_info.get("planName") or "Plan",
        "billingCycleEnd": cycle_end,
        "daysLeft": days_left,
        "resetDate": reset_local,
        "resetIso": reset_iso,
        # Cursor Models pool (Auto + Composer + Cursor Grok, etc.)
        "auto": plan_usage.get("autoPercentUsed"),
        # Other / named-model API pool
        "api": plan_usage.get("apiPercentUsed"),
        "included": plan_usage.get("totalPercentUsed"),
        "spendPct": spend_pct,
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
    }
    json.dump(out, sys.stdout, separators=(",", ":"))
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
