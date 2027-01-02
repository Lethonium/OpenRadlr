"""The bike types: what each changes in the race bike of `bike.py`."""
from bike import Bike
from city_bike import City, Touring
from gravel_bike import Gravel
from sleigh_bike import Sleigh

KINDS = {"road": Bike, "gravel": Gravel, "city": City, "touring": Touring, "sleigh": Sleigh}
