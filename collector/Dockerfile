# For documentation see https://github.com/sclorg/s2i-python-container
# The collector has no runtime dependencies, so the image needs neither uv nor downloads besides this base image
FROM registry.access.redhat.com/ubi10/python-314-minimal:10.3-1797982954@sha256:8503e24454194aafb23003a8f6898b8a93cca93f9bcb4fb5324d47918057f3f3

COPY *.py garages.json ./

CMD ["python3", "-u", "main.py"]
