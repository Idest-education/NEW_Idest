from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert "device" in data


def test_models_list_endpoint():
    response = client.get("/models")
    assert response.status_code == 200
    data = response.json()
    assert "base_model_default" in data
    assert "available_checkpoints" in data


def test_train_validation_error():
    # Invalid iters parameter (< 50)
    response = client.post("/train", json={"iters": 10})
    assert response.status_code == 422
