import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from garages import GARAGES_PATH, Prices, load_garages

VALID = {
    "pNumber": "P19",
    "name": "Parkhaus am Stachus",
    "address": None,
    "operatorUrl": None,
    "location": [11.565, 48.139],
    "entrances": [[11.566, 48.139]],
}

PRICES = {"hourlyRate": 4.5, "dailyMaximum": 32, "asOf": "2026-12-01"}


def load(entries: object):
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "garages.json"
        path.write_text(json.dumps(entries), encoding="utf-8")
        return load_garages(path)


class LoadGaragesTest(unittest.TestCase):
    def test_the_checked_in_file_is_valid(self):
        load_garages(GARAGES_PATH)

    def test_loads_a_garage(self):
        [garage] = load([VALID])
        self.assertEqual(garage.p_number, "P19")
        self.assertEqual(garage.entrances, ((11.566, 48.139),))

    def test_rejects_missing_and_unknown_keys(self):
        with self.assertRaisesRegex(ValueError, "expected exactly the keys"):
            load([{**VALID, "capacity": 390}])

    def test_rejects_a_p_number_that_is_not_a_string(self):
        with self.assertRaisesRegex(ValueError, "pNumber"):
            load([{**VALID, "pNumber": 19}])

    def test_rejects_a_garage_without_entrance(self):
        with self.assertRaisesRegex(ValueError, "entrances"):
            load([{**VALID, "entrances": []}])

    def test_rejects_invalid_coordinates(self):
        with self.assertRaisesRegex(ValueError, "coordinates"):
            load([{**VALID, "location": [48.139]}])

    def test_a_garage_without_prices_has_none(self):
        [garage] = load([VALID])
        self.assertIsNone(garage.prices)

    def test_loads_optional_prices(self):
        [garage] = load([{**VALID, "prices": PRICES}])
        self.assertEqual(garage.prices, Prices(hourly_rate=4.5, daily_maximum=32.0, as_of=date(2026, 12, 1)))

    def test_treats_null_prices_as_unknown(self):
        [garage] = load([{**VALID, "prices": None}])
        self.assertIsNone(garage.prices)

    def test_allows_only_one_of_the_amounts(self):
        [garage] = load([{**VALID, "prices": {**PRICES, "dailyMaximum": None}}])
        self.assertEqual(garage.prices.daily_maximum, None)

    def test_rejects_prices_without_any_amount(self):
        with self.assertRaisesRegex(ValueError, "at least"):
            load([{**VALID, "prices": {**PRICES, "hourlyRate": None, "dailyMaximum": None}}])

    def test_rejects_missing_and_unknown_price_keys(self):
        with self.assertRaisesRegex(ValueError, "prices must have exactly the keys"):
            load([{**VALID, "prices": {"hourlyRate": 4.5, "asOf": "2026-12-01"}}])

    def test_rejects_invalid_amounts(self):
        for amount in (-1, "4,50", True):
            with self.subTest(amount=amount), self.assertRaisesRegex(ValueError, "prices.hourlyRate"):
                load([{**VALID, "prices": {**PRICES, "hourlyRate": amount}}])

    def test_rejects_an_invalid_date(self):
        with self.assertRaisesRegex(ValueError, "prices.asOf"):
            load([{**VALID, "prices": {**PRICES, "asOf": "01.12.2026"}}])

    def test_rejects_duplicate_p_numbers(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            load([VALID, VALID])


if __name__ == "__main__":
    unittest.main()
