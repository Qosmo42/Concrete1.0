.PHONY: data report test

data:
	python generate_data.py

report:
	python report.py

test:
	python -m unittest discover -s tests -v
