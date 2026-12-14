"""Call the installed Lyrica route locally without starting an HTTP server."""
import contextlib
import json
import os
import sys

sys.path.insert(0, os.getcwd())
with contextlib.redirect_stdout(sys.stderr):
    from src.app import app

    params = json.load(sys.stdin)
    params.update(timestamps="true", word="true")
    response = app.test_client().get("/lyrics/", query_string=params)
    result = response.get_json()
json.dump(result, sys.stdout)
