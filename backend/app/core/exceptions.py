"""Contract error envelope: {"statusCode": int, "message": "<CODE>"}."""

STATUS_BY_CODE = {
    "INVALID_REQUEST": 400,
    "INVALID_TIMESTAMP": 400,
    "NO_DOOR_FREE": 409,
    "CARRIER_LIMIT_EXCEEDED": 409,
    "CANCEL_CUTOFF_PASSED": 409,
    "ALREADY_CANCELLED": 409,
    "ALREADY_EXECUTED": 409,
    "NOT_FOUND": 404,
    "INVALID_SLOTS": 422,
    "INVALID_START": 422,
    "OUTSIDE_OPERATING_HOURS": 422,
    "START_IN_PAST": 422,
}


class ApiError(Exception):
    def __init__(self, code: str, status: int | None = None):
        self.code = code
        self.status = status or STATUS_BY_CODE.get(code, 400)
        super().__init__(code)


def envelope(data, status_code: int) -> dict:
    return {"data": data, "statusCode": status_code, "message": "SUCCESS"}
