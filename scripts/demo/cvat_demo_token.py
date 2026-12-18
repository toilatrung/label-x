"""Chạy trong container cvat_server (manage.py shell): tạo PAT CHỈ ĐỌC cho tài khoản demo CVAT.

Chỉ dùng cho demo local; in một dòng `PAT=<token>` để demo.sh ghi vào CVAT_SERVICE_TOKEN.
Môi trường thật dùng infrastructure/cvat/provision-reader.py (tài khoản dịch vụ không đặc quyền).
"""

import os
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone

from cvat.apps.access_tokens.models import AccessToken

NAME = "LabelX demo read-only"
owner = get_user_model().objects.get(username=os.environ["DEMO_CVAT_USER"])
AccessToken.objects.filter(owner=owner, name=NAME).delete()
_, raw = AccessToken.objects.create_key(
    name=NAME, owner=owner, read_only=True, expiry_date=timezone.now() + timedelta(days=30)
)
print("PAT=" + raw)
