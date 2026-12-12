from django.http import HttpResponse
from django.urls import path

import dovetail_django


def publish(request):
    # A plain sync view, as in a WSGI app.
    cursor = dovetail_django.publish("n", {"data": {"type": "note", "id": request.GET["id"]}})
    return HttpResponse(cursor)


urlpatterns = [path("publish", publish)]
