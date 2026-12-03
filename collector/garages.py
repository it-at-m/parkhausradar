import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path

GARAGES_PATH = Path(__file__).with_name("garages.json")

Coordinates = tuple[float, float]

PRICES_KEYS = {"hourlyRate", "dailyMaximum", "asOf"}


@dataclass(frozen=True)
class Prices:
    """Parking fees in euros, maintained by hand, so they carry the date they were checked on."""

    hourly_rate: float | None
    daily_maximum: float | None
    as_of: date


@dataclass(frozen=True)
class Garage:
    p_number: str
    name: str
    address: str | None
    operator_url: str | None
    location: Coordinates
    entrances: tuple[Coordinates, ...]
    prices: Prices | None = None


def load_garages(path: Path = GARAGES_PATH) -> list[Garage]:
    entries = json.loads(path.read_text(encoding="utf-8"))
    garages = [_parse_garage(index, entry) for index, entry in enumerate(entries)]

    p_numbers = [garage.p_number for garage in garages]
    duplicates = sorted({p for p in p_numbers if p_numbers.count(p) > 1})
    if duplicates:
        raise ValueError(f"{path.name}: duplicate P-Numbers {duplicates}")
    return garages


def _parse_garage(index: int, entry: dict) -> Garage:
    where = f"garages.json entry {index}"
    expected_keys = {"pNumber", "name", "address", "operatorUrl", "location", "entrances"}
    # "prices" is optional, most garages have no maintained prices
    if set(entry) - {"prices"} != expected_keys:
        raise ValueError(f"{where}: expected exactly the keys {sorted(expected_keys)} and optionally prices, got {sorted(entry)}")
    if not isinstance(entry["pNumber"], str) or not entry["pNumber"]:
        raise ValueError(f"{where}: pNumber must be a non-empty string, got {entry['pNumber']!r}")
    if not entry["name"]:
        raise ValueError(f"{where}: name must not be empty")
    if not entry["entrances"]:
        raise ValueError(f"{where}: entrances must not be empty")

    return Garage(
        p_number=entry["pNumber"],
        name=entry["name"],
        address=entry["address"],
        operator_url=entry["operatorUrl"],
        location=_parse_coordinates(where, entry["location"]),
        entrances=tuple(_parse_coordinates(where, entrance) for entrance in entry["entrances"]),
        prices=_parse_prices(where, entry["prices"]) if entry.get("prices") is not None else None,
    )


def _parse_prices(where: str, value: dict) -> Prices:
    if not isinstance(value, dict) or set(value) != PRICES_KEYS:
        raise ValueError(f"{where}: prices must have exactly the keys {sorted(PRICES_KEYS)}, got {value!r}")
    amounts = {key: value[key] for key in ("hourlyRate", "dailyMaximum")}
    for key, amount in amounts.items():
        if amount is not None and (isinstance(amount, bool) or not isinstance(amount, int | float) or amount < 0):
            raise ValueError(f"{where}: prices.{key} must be a non-negative number of euros or null, got {amount!r}")
    if all(amount is None for amount in amounts.values()):
        raise ValueError(f"{where}: prices needs at least hourlyRate or dailyMaximum")
    try:
        as_of = date.fromisoformat(value["asOf"])
    except TypeError, ValueError:
        raise ValueError(f"{where}: prices.asOf must be a date like 2026-12-01, got {value['asOf']!r}") from None
    return Prices(
        hourly_rate=None if amounts["hourlyRate"] is None else float(amounts["hourlyRate"]),
        daily_maximum=None if amounts["dailyMaximum"] is None else float(amounts["dailyMaximum"]),
        as_of=as_of,
    )


def _parse_coordinates(where: str, value: list[float]) -> Coordinates:
    """GeoJSON order: longitude, latitude."""
    if len(value) != 2:
        raise ValueError(f"{where}: coordinates must be [longitude, latitude], got {value!r}")
    longitude, latitude = value
    if not (-180 <= longitude <= 180 and -90 <= latitude <= 90):
        raise ValueError(f"{where}: coordinates out of range: {value!r}")
    return (float(longitude), float(latitude))
