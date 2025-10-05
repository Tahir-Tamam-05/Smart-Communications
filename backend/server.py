from fastapi import FastAPI, APIRouter, HTTPException, UploadFile, File
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime
import cv2
import mediapipe as mp
import numpy as np
import base64
import json
import io
from PIL import Image
import pyttsx3
import threading

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI(title="Smart Communications API", version="1.0.0")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Initialize MediaPipe
mp_hands = mp.solutions.hands
mp_drawing = mp.solutions.drawing_utils
mp_drawing_styles = mp.solutions.drawing_styles

# Initialize hands detector
hands = mp_hands.Hands(
    static_image_mode=False,
    max_num_hands=2,
    min_detection_confidence=0.5,
    min_tracking_confidence=0.5
)

# Initialize TTS engine with error handling
tts_engine = None
try:
    tts_engine = pyttsx3.init()
    tts_engine.setProperty('rate', 150)
    tts_engine.setProperty('volume', 0.9)
    logger.info("TTS engine initialized successfully")
except Exception as e:
    logger.warning(f"TTS engine initialization failed: {e}. TTS features will be disabled.")

# Define Models
class StatusCheck(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class StatusCheckCreate(BaseModel):
    client_name: str

class GestureDetectionRequest(BaseModel):
    image_data: str  # base64 encoded image
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class HandLandmark(BaseModel):
    x: float
    y: float
    z: float

class DetectedHand(BaseModel):
    landmarks: List[HandLandmark]
    handedness: str  # "Left" or "Right"
    confidence: float

class GestureDetectionResponse(BaseModel):
    success: bool
    hands: List[DetectedHand]
    gesture_prediction: Optional[str] = None
    confidence: Optional[float] = None
    message: str

class TTSRequest(BaseModel):
    text: str
    voice_id: Optional[str] = None
    rate: Optional[int] = 150

class CustomGesture(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: str
    landmarks_data: List[Dict[str, Any]]  # Store normalized landmark positions
    created_at: datetime = Field(default_factory=datetime.utcnow)
    user_id: Optional[str] = None

class CustomGestureCreate(BaseModel):
    name: str
    description: str
    image_data: str  # base64 encoded training image

def decode_base64_image(base64_string: str) -> np.ndarray:
    """Convert base64 string to OpenCV image"""
    try:
        # Remove data URL prefix if present
        if 'data:image' in base64_string:
            base64_string = base64_string.split(',')[1]
        
        # Decode base64
        image_data = base64.b64decode(base64_string)
        
        # Convert to PIL Image
        pil_image = Image.open(io.BytesIO(image_data))
        
        # Convert to RGB if needed
        if pil_image.mode != 'RGB':
            pil_image = pil_image.convert('RGB')
        
        # Convert to OpenCV format
        opencv_image = cv2.cvtColor(np.array(pil_image), cv2.COLOR_RGB2BGR)
        
        return opencv_image
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid image data: {str(e)}")

def normalize_landmarks(landmarks) -> List[Dict[str, float]]:
    """Normalize hand landmarks for consistent gesture recognition"""
    normalized = []
    
    if not landmarks:
        return normalized
    
    # Get wrist position as reference point
    wrist = landmarks[0]
    
    for landmark in landmarks:
        # Normalize relative to wrist position
        normalized.append({
            'x': landmark.x - wrist.x,
            'y': landmark.y - wrist.y,
            'z': landmark.z - wrist.z
        })
    
    return normalized

def classify_gesture(landmarks) -> tuple[str, float]:
    """Basic gesture classification based on hand landmarks"""
    if not landmarks or len(landmarks) < 21:
        return "unknown", 0.0
    
    # Simple rule-based classification for MVP
    # Get key landmark positions
    thumb_tip = landmarks[4]
    index_tip = landmarks[8]
    middle_tip = landmarks[12]
    ring_tip = landmarks[16]
    pinky_tip = landmarks[20]
    
    # Get MCP joints (base of fingers)
    index_mcp = landmarks[5]
    middle_mcp = landmarks[9]
    ring_mcp = landmarks[13]
    pinky_mcp = landmarks[17]
    
    # Simple gesture detection
    fingers_up = []
    
    # Thumb (special case - check x coordinate)
    if thumb_tip.x > landmarks[3].x:  # Thumb tip vs thumb joint
        fingers_up.append(1)
    else:
        fingers_up.append(0)
    
    # Other fingers (check y coordinate)
    finger_tips = [index_tip, middle_tip, ring_tip, pinky_tip]
    finger_mcps = [index_mcp, middle_mcp, ring_mcp, pinky_mcp]
    
    for tip, mcp in zip(finger_tips, finger_mcps):
        if tip.y < mcp.y:  # Finger is up
            fingers_up.append(1)
        else:
            fingers_up.append(0)
    
    # Classify based on finger pattern
    total_fingers = sum(fingers_up)
    
    if fingers_up == [0, 1, 1, 0, 0]:
        return "peace_sign", 0.85
    elif fingers_up == [1, 0, 0, 0, 0]:
        return "thumbs_up", 0.9
    elif fingers_up == [1, 1, 0, 0, 0]:
        return "two", 0.8
    elif fingers_up == [1, 1, 1, 0, 0]:
        return "three", 0.8
    elif fingers_up == [1, 1, 1, 1, 0]:
        return "four", 0.8
    elif fingers_up == [1, 1, 1, 1, 1]:
        return "five", 0.9
    elif total_fingers == 0:
        return "fist", 0.85
    elif fingers_up == [0, 1, 0, 0, 0]:
        return "pointing", 0.8
    else:
        return "unknown", 0.3

# Add routes to the router
@api_router.get("/")
async def root():
    return {"message": "Smart Communications API", "version": "1.0.0"}

@api_router.post("/detect-gesture", response_model=GestureDetectionResponse)
async def detect_gesture(request: GestureDetectionRequest):
    """Detect hand gestures from camera image"""
    try:
        # Decode the image
        image = decode_base64_image(request.image_data)
        
        # Convert BGR to RGB for MediaPipe
        rgb_image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        
        # Process with MediaPipe
        results = hands.process(rgb_image)
        
        detected_hands = []
        gesture_prediction = None
        confidence = 0.0
        
        if results.multi_hand_landmarks and results.multi_handedness:
            for hand_landmarks, handedness in zip(results.multi_hand_landmarks, results.multi_handedness):
                # Convert landmarks to our format
                landmarks = []
                for lm in hand_landmarks.landmark:
                    landmarks.append(HandLandmark(x=lm.x, y=lm.y, z=lm.z))
                
                # Get handedness
                hand_label = handedness.classification[0].label
                hand_confidence = handedness.classification[0].score
                
                detected_hands.append(DetectedHand(
                    landmarks=landmarks,
                    handedness=hand_label,
                    confidence=hand_confidence
                ))
                
                # Classify gesture for the first hand
                if not gesture_prediction:
                    gesture, conf = classify_gesture(hand_landmarks.landmark)
                    gesture_prediction = gesture
                    confidence = conf
        
        return GestureDetectionResponse(
            success=True,
            hands=detected_hands,
            gesture_prediction=gesture_prediction,
            confidence=confidence,
            message=f"Detected {len(detected_hands)} hand(s)"
        )
        
    except Exception as e:
        logging.error(f"Gesture detection error: {str(e)}")
        return GestureDetectionResponse(
            success=False,
            hands=[],
            message=f"Error: {str(e)}"
        )

@api_router.post("/speak")
async def speak_text(request: TTSRequest):
    """Convert text to speech"""
    try:
        if not tts_engine:
            return {"success": False, "message": "TTS engine not available"}
            
        def speak():
            tts_engine.setProperty('rate', request.rate)
            tts_engine.say(request.text)
            tts_engine.runAndWait()
        
        # Run TTS in background thread to avoid blocking
        thread = threading.Thread(target=speak)
        thread.daemon = True
        thread.start()
        
        return {"success": True, "message": f"Speaking: {request.text}"}
        
    except Exception as e:
        logging.error(f"TTS error: {str(e)}")
        return {"success": False, "message": f"TTS error: {str(e)}"}

@api_router.post("/custom-gesture", response_model=CustomGesture)
async def create_custom_gesture(request: CustomGestureCreate):
    """Create a custom gesture from training data"""
    try:
        # Decode and process the training image
        image = decode_base64_image(request.image_data)
        rgb_image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        
        # Detect hands in training image
        results = hands.process(rgb_image)
        
        if not results.multi_hand_landmarks:
            raise HTTPException(status_code=400, detail="No hands detected in training image")
        
        # Use first detected hand
        hand_landmarks = results.multi_hand_landmarks[0]
        normalized_landmarks = normalize_landmarks(hand_landmarks.landmark)
        
        # Create custom gesture object
        custom_gesture = CustomGesture(
            name=request.name,
            description=request.description,
            landmarks_data=normalized_landmarks
        )
        
        # Store in database
        await db.custom_gestures.insert_one(custom_gesture.dict())
        
        return custom_gesture
        
    except HTTPException:
        raise
    except Exception as e:
        logging.error(f"Custom gesture creation error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Error creating custom gesture: {str(e)}")

@api_router.get("/custom-gestures", response_model=List[CustomGesture])
async def get_custom_gestures(user_id: Optional[str] = None):
    """Get all custom gestures"""
    try:
        query = {}
        if user_id:
            query["user_id"] = user_id
            
        gestures = await db.custom_gestures.find(query).to_list(100)
        return [CustomGesture(**gesture) for gesture in gestures]
        
    except Exception as e:
        logging.error(f"Error fetching custom gestures: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Error fetching gestures: {str(e)}")

@api_router.get("/gesture-library")
async def get_gesture_library():
    """Get library of supported gestures"""
    return {
        "supported_gestures": [
            {"name": "thumbs_up", "description": "Thumbs up gesture"},
            {"name": "peace_sign", "description": "Peace sign with index and middle finger"},
            {"name": "pointing", "description": "Pointing with index finger"},
            {"name": "fist", "description": "Closed fist"},
            {"name": "two", "description": "Two fingers up"},
            {"name": "three", "description": "Three fingers up"},
            {"name": "four", "description": "Four fingers up"},
            {"name": "five", "description": "Open hand with all fingers"},
        ],
        "total_gestures": 8
    }

# Legacy status check endpoints
@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.dict()
    status_obj = StatusCheck(**status_dict)
    _ = await db.status_checks.insert_one(status_obj.dict())
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    status_checks = await db.status_checks.find().to_list(1000)
    return [StatusCheck(**status_check) for status_check in status_checks]

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("startup")
async def startup_event():
    logger.info("Smart Communications API started")

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
    logger.info("Database client closed")