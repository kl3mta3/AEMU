import base64
import json
import os
import sys
import urllib.error
import urllib.request

TOKEN = os.environ["AEMU_TEST_TOKEN"]
REPO = "kl3mta3/IEMU_Test"
HERE = os.path.dirname(os.path.abspath(__file__))


def call(method, path, body=None):
    request = urllib.request.Request(
        "https://api.github.com" + path,
        method=method,
        data=json.dumps(body).encode() if body else None,
        headers={"Authorization": "Bearer " + TOKEN, "Accept": "application/vnd.github+json", "User-Agent": "aemu"},
    )
    try:
        with urllib.request.urlopen(request) as response:
            return response.status, json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read() or b"{}")


def push():
    folder = os.path.join(HERE, "workflows")
    for name in sorted(os.listdir(folder)):
        path = "/repos/%s/contents/.github/workflows/%s" % (REPO, name)
        status, found = call("GET", path + "?ref=main")
        body = {"message": ("Update " if status == 200 else "Add ") + name, "content": base64.b64encode(open(os.path.join(folder, name), "rb").read()).decode(), "branch": "main"}
        if status == 200:
            body["sha"] = found["sha"]
        print(name, call("PUT", path, body)[0])


def runs(count=4):
    for run in call("GET", "/repos/%s/actions/runs?per_page=%d" % (REPO, count))[1]["workflow_runs"]:
        print(run["id"], run["name"], run["status"], run["conclusion"], run["created_at"][11:19])
        if "steps" in sys.argv:
            for job in call("GET", "/repos/%s/actions/runs/%d/jobs" % (REPO, run["id"]))[1]["jobs"]:
                for step in job["steps"]:
                    print("   ", step["name"], step["status"], step["conclusion"])


if __name__ == "__main__":
    if "push" in sys.argv:
        push()
    runs()
