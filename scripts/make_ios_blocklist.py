"""Build the iOS content blocker (WKContentRuleList) from the shared ad-block host lists.

usage: make_ios_blocklist.py OUT_JSON  (run from the repository root)
Hosts on the allow-list are skipped, including their sub-domains, so streams keep working.
"""
import json, re, sys

def hosts(path):
    with open(path, encoding="utf-8") as fh:
        return [l.strip().lower() for l in fh if l.strip() and not l.lstrip().startswith("#")]

allow = hosts("web/adblock/adblock-allow.txt")
block = sorted(set(hosts("web/adblock/adblock-hosts.txt")) | set(hosts("desktop/strict-hosts.txt")))

def allowed(h):
    return any(h == a or h.endswith("." + a) for a in allow)

rules = []
for h in block:
    if allowed(h):
        continue
    esc = re.escape(h)
    rules.append({"trigger": {"url-filter": r"^https?://([^/]*\.)?" + esc + r"[:/?#]|^https?://" + esc + "$"},
                  "action": {"type": "block"}})
out = sys.argv[1]
with open(out, "w", encoding="utf-8") as fh:
    json.dump(rules, fh, indent=1)
print("wrote", len(rules), "rules to", out)
