# For documentation see https://github.com/sclorg/s2i-python-container
# The collector has no runtime dependencies, so the image needs neither uv nor downloads besides this base image
FROM registry.access.redhat.com/ubi10/python-314-minimal:10.3-1796253021@sha256:6e0952caf3f8d2d658cef215d204192dae3052bee7232c1857d3981fb8ca80c2

COPY *.py garages.json ./

CMD ["python3", "-u", "main.py"]
