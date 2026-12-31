from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "jarvis-ai"
    assert "ollama" in body


def test_hardware_recommendations_endpoint():
    response = client.get("/v1/hardware/recommendations")
    assert response.status_code == 200
    body = response.json()
    assert "hardware" in body
    assert "recommendations" in body
    assert len(body["recommendations"]) >= 4
