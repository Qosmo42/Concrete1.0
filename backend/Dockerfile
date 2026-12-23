FROM public.ecr.aws/lambda/python:3.12
COPY requirements.txt .
RUN pip install --no-cache-dir --target "${LAMBDA_TASK_ROOT}" -r requirements.txt
COPY *.py ${LAMBDA_TASK_ROOT}/backend/
CMD ["backend.service.task"]
