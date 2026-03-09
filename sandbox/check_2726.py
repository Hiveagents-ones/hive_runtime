import django, os, json
os.environ["DJANGO_SETTINGS_MODULE"] = "backend.settings"
django.setup()

import redis
r = redis.Redis(host="localhost", port=6379, db=0, decode_responses=True)

# Check queue
queue_key = "claudecode:tasks:2726:d51dffae01e14ebd9246a8d7649b4935"
qlen = r.llen(queue_key)
print(f"Queue: {qlen} items")

# Check pending callbacks
pending = list(r.scan_iter("pending_callback:*"))
proj_pending = [k for k in pending if "6917644b" in k]
print(f"Pending callbacks for round: {len(proj_pending)}")
for k in proj_pending[:3]:
    val = r.get(k)
    if val:
        d = json.loads(val)
        aid = d.get("agent_id", "?")
        nid = d.get("node_id", "?")
        print(f"  {k}: agent={aid} node={nid}")

# Check stream events (from new ECS transparency)
stream_key = "stream_events:6917644b-663d-4e20-bf3a-38a6cf083236"
stream_len = r.llen(stream_key)
print(f"Stream events (ECS transparency): {stream_len}")
if stream_len > 0:
    latest = r.lrange(stream_key, -5, -1)
    for item in latest:
        data = json.loads(item)
        evt_type = data.get("type", "?")
        ts = data.get("timestamp", "?")
        inner = data.get("data", {})
        tool = inner.get("tool_name", "")
        agent = inner.get("agent_name", "")
        desc = inner.get("description", "")[:80]
        print(f"  {ts} | {evt_type} | agent={agent} | tool={tool} | {desc}")

# Check Celery reserved/active tasks
from execution.models import ExecutionRound
er = ExecutionRound.objects.get(pk="6917644b-663d-4e20-bf3a-38a6cf083236")
print(f"\nRound status: {er.status}")
print(f"Progress: {er.progress.progress_percent}%" if hasattr(er, 'progress') else "No progress")

# Check recent Celery logs
tgs = er.task_graph_state or {}
nodes = tgs.get("nodes", [])
print(f"\nTask graph nodes: {len(nodes)}")
for n in nodes:
    print(f"  {n['node_id']}: agent={n.get('agent_name', n.get('agent_id', '?'))} status={n.get('status', '?')}")
