"""Entry point: serves the API and the dashboard on one port.

From backend/:  python app.py
"""
from flask import Flask, jsonify, request
from werkzeug.exceptions import HTTPException

import config
from services import trip_queries as q
from services.filters import BadRequest

app = Flask(__name__, static_folder=str(config.FRONTEND), static_url_path="")


@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.get("/api/meta")
def meta():
    return jsonify(q.meta())


@app.get("/api/filter-options")
def filter_options():
    return jsonify(q.filter_options())


@app.get("/api/summary")
def summary():
    return jsonify(q.summary(request.args))


@app.get("/api/by-hour")
def by_hour():
    return jsonify(q.by_hour(request.args))


@app.get("/api/by-day-hour")
def by_day_hour():
    return jsonify(q.by_day_hour(request.args))


@app.get("/api/zones")
def zones():
    return jsonify(q.zone_activity(request.args))


@app.get("/api/routes/top")
def top_routes():
    return jsonify(q.top_routes(request.args))


@app.get("/api/trips")
def trips():
    return jsonify(q.list_trips(request.args))


@app.get("/api/trips/<trip_id>")
def trip(trip_id):
    found = q.trip_by_id(trip_id)
    if not found:
        return jsonify(error="Trip not found"), 404
    return jsonify(found)


@app.errorhandler(Exception)
def handle_error(err):
    """Clear message for bad input, no internal details for anything else."""
    if isinstance(err, BadRequest):
        return jsonify(error=str(err)), 400
    if isinstance(err, HTTPException):
        return err
    app.logger.exception(err)
    return jsonify(error="Server error. Check the terminal for details."), 500


if __name__ == "__main__":
    app.run(port=config.PORT)
