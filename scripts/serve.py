import uvicorn

from backend.config import Settings

if __name__ == "__main__":
    config = Settings.load()
    uvicorn.run("backend.main:app", host=config.app_host, port=config.app_port)
