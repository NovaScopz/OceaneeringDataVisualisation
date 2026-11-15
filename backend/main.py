from fastapi import FastAPI, UploadFile, File
from e57_processor import parse_e57_header
import os

# create FastAPI application instance
app = FastAPI()

# directory for storing uploaded scan files
UPLOAD_DIR = "uploads"

# create the uploads directory if it doesn't exist already
os.makedirs(UPLOAD_DIR, exist_ok=True)


@app.post("/upload")
async def upload_file(file: UploadFile = File(...)):
    """
    sccepts an uploaded file, saves it to local storage,
    validates the ASTM E57 header and returns extracted metadata.
    """

    # build the destination file path
    file_path = os.path.join(UPLOAD_DIR, file.filename)

    # save the uploaded file
    with open(file_path, "wb") as f:
        f.write(await file.read())

    try:
        # validate the E57 file and extract header information
        metadata = parse_e57_header(file_path)

        # return successful validation response
        return {
            "valid": True,
            "filename": file.filename,
            "metadata": metadata
        }

    except Exception as e:
        # return failure response
        return {
            "valid": False,
            "filename": file.filename,
            "error": str(e)
        }