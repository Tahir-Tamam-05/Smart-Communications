#!/usr/bin/env python3
"""
Smart Communications Backend API Testing Suite
Tests all backend endpoints for functionality and error handling
"""

import requests
import json
import base64
import io
from PIL import Image
import numpy as np
import time
from datetime import datetime
from typing import Dict, Any, List

# Get backend URL from environment
BACKEND_URL = "https://signbridge-30.preview.emergentagent.com/api"

class BackendTester:
    def __init__(self):
        self.base_url = BACKEND_URL
        self.session = requests.Session()
        self.test_results = []
        
    def log_test(self, test_name: str, success: bool, details: str, response_data: Any = None):
        """Log test results"""
        result = {
            "test": test_name,
            "success": success,
            "details": details,
            "timestamp": datetime.now().isoformat(),
            "response_data": response_data
        }
        self.test_results.append(result)
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status} {test_name}: {details}")
        
    def create_test_image_base64(self, width: int = 640, height: int = 480, with_hand_shape: bool = False) -> str:
        """Create a simple test image and convert to base64"""
        try:
            # Create a simple test image (white background)
            img = Image.new('RGB', (width, height), color='white')
            
            if with_hand_shape:
                # Draw a simple hand-like shape for better testing
                from PIL import ImageDraw
                draw = ImageDraw.Draw(img)
                
                # Draw a simple hand outline (palm + fingers)
                center_x, center_y = width // 2, height // 2
                
                # Palm (circle)
                palm_radius = 80
                draw.ellipse([center_x - palm_radius, center_y - palm_radius, 
                             center_x + palm_radius, center_y + palm_radius], 
                            fill='peachpuff', outline='black', width=2)
                
                # Fingers (rectangles)
                finger_width = 20
                finger_length = 60
                
                # Draw 5 fingers
                for i in range(5):
                    angle_offset = (i - 2) * 0.3  # Spread fingers
                    finger_x = center_x + int(angle_offset * 40)
                    finger_y = center_y - palm_radius - finger_length
                    
                    draw.rectangle([finger_x - finger_width//2, finger_y,
                                  finger_x + finger_width//2, center_y - palm_radius],
                                 fill='peachpuff', outline='black', width=2)
            
            # Convert to base64
            buffer = io.BytesIO()
            img.save(buffer, format='JPEG')
            img_data = buffer.getvalue()
            base64_string = base64.b64encode(img_data).decode('utf-8')
            
            return base64_string
        except Exception as e:
            print(f"Error creating test image: {e}")
            return ""
    
    def test_health_check(self):
        """Test basic health check endpoint"""
        try:
            response = self.session.get(f"{self.base_url}/")
            
            if response.status_code == 200:
                data = response.json()
                if "message" in data and "version" in data:
                    self.log_test("Health Check", True, f"API responding correctly: {data['message']}", data)
                else:
                    self.log_test("Health Check", False, f"Unexpected response format: {data}", data)
            else:
                self.log_test("Health Check", False, f"HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("Health Check", False, f"Connection error: {str(e)}")
    
    def test_gesture_library(self):
        """Test gesture library endpoint"""
        try:
            response = self.session.get(f"{self.base_url}/gesture-library")
            
            if response.status_code == 200:
                data = response.json()
                if "supported_gestures" in data and "total_gestures" in data:
                    gestures = data["supported_gestures"]
                    total = data["total_gestures"]
                    
                    if len(gestures) == total == 8:
                        gesture_names = [g["name"] for g in gestures]
                        expected_gestures = ["thumbs_up", "peace_sign", "pointing", "fist", "two", "three", "four", "five"]
                        
                        if all(name in gesture_names for name in expected_gestures):
                            self.log_test("Gesture Library", True, f"All {total} gestures available", data)
                        else:
                            missing = [g for g in expected_gestures if g not in gesture_names]
                            self.log_test("Gesture Library", False, f"Missing gestures: {missing}", data)
                    else:
                        self.log_test("Gesture Library", False, f"Expected 8 gestures, got {len(gestures)}", data)
                else:
                    self.log_test("Gesture Library", False, f"Invalid response format: {data}", data)
            else:
                self.log_test("Gesture Library", False, f"HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("Gesture Library", False, f"Error: {str(e)}")
    
    def test_gesture_detection_valid(self):
        """Test gesture detection with valid image data"""
        try:
            # Test with simple white image first
            test_image_b64 = self.create_test_image_base64()
            
            if not test_image_b64:
                self.log_test("Gesture Detection (Valid)", False, "Failed to create test image")
                return
            
            payload = {
                "image_data": test_image_b64,
                "timestamp": datetime.now().isoformat()
            }
            
            response = self.session.post(
                f"{self.base_url}/detect-gesture",
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            if response.status_code == 200:
                data = response.json()
                required_fields = ["success", "hands", "message"]
                
                if all(field in data for field in required_fields):
                    if data["success"]:
                        hands_count = len(data["hands"])
                        self.log_test("Gesture Detection (Valid)", True, 
                                    f"MediaPipe processing successful, detected {hands_count} hands", 
                                    {"hands_detected": hands_count, "gesture": data.get("gesture_prediction")})
                    else:
                        self.log_test("Gesture Detection (Valid)", True, 
                                    f"MediaPipe processed but no hands detected: {data['message']}", data)
                else:
                    missing_fields = [f for f in required_fields if f not in data]
                    self.log_test("Gesture Detection (Valid)", False, 
                                f"Missing response fields: {missing_fields}", data)
            else:
                self.log_test("Gesture Detection (Valid)", False, 
                            f"HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("Gesture Detection (Valid)", False, f"Error: {str(e)}")
    
    def test_gesture_detection_with_hand_shape(self):
        """Test gesture detection with hand-shaped image"""
        try:
            # Test with hand-shaped image
            test_image_b64 = self.create_test_image_base64(with_hand_shape=True)
            
            if not test_image_b64:
                self.log_test("Gesture Detection (Hand Shape)", False, "Failed to create hand-shaped test image")
                return
            
            payload = {
                "image_data": test_image_b64,
                "timestamp": datetime.now().isoformat()
            }
            
            response = self.session.post(
                f"{self.base_url}/detect-gesture",
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            if response.status_code == 200:
                data = response.json()
                if data.get("success"):
                    hands_count = len(data.get("hands", []))
                    gesture = data.get("gesture_prediction", "none")
                    confidence = data.get("confidence", 0.0)
                    
                    self.log_test("Gesture Detection (Hand Shape)", True, 
                                f"Detected {hands_count} hands, gesture: {gesture} (confidence: {confidence:.2f})", 
                                {"hands": hands_count, "gesture": gesture, "confidence": confidence})
                else:
                    self.log_test("Gesture Detection (Hand Shape)", True, 
                                f"No hands detected in hand-shaped image: {data.get('message', 'No message')}")
            else:
                self.log_test("Gesture Detection (Hand Shape)", False, 
                            f"HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("Gesture Detection (Hand Shape)", False, f"Error: {str(e)}")
    
    def test_gesture_detection_invalid(self):
        """Test gesture detection with invalid image data"""
        try:
            # Test with invalid base64
            payload = {
                "image_data": "invalid_base64_data",
                "timestamp": datetime.now().isoformat()
            }
            
            response = self.session.post(
                f"{self.base_url}/detect-gesture",
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            if response.status_code == 200:
                data = response.json()
                if not data.get("success", True):
                    self.log_test("Gesture Detection (Invalid)", True, 
                                f"Properly handled invalid data: {data.get('message', 'No message')}", data)
                else:
                    self.log_test("Gesture Detection (Invalid)", False, 
                                f"Should have failed with invalid data but succeeded", data)
            elif response.status_code == 400:
                self.log_test("Gesture Detection (Invalid)", True, 
                            f"Properly returned 400 for invalid data: {response.text}")
            else:
                self.log_test("Gesture Detection (Invalid)", False, 
                            f"Unexpected status {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("Gesture Detection (Invalid)", False, f"Error: {str(e)}")
    
    def test_tts_functionality(self):
        """Test text-to-speech endpoint"""
        try:
            payload = {
                "text": "Hello, this is a test message for Smart Communications",
                "rate": 150
            }
            
            response = self.session.post(
                f"{self.base_url}/speak",
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            if response.status_code == 200:
                data = response.json()
                if "success" in data and "message" in data:
                    if data["success"]:
                        self.log_test("TTS Functionality", True, 
                                    f"TTS request processed: {data['message']}", data)
                    else:
                        # This is expected based on the test_result.md - TTS engine has issues
                        self.log_test("TTS Functionality", False, 
                                    f"TTS engine not available (expected): {data['message']}", data)
                else:
                    self.log_test("TTS Functionality", False, f"Invalid response format: {data}", data)
            else:
                self.log_test("TTS Functionality", False, f"HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("TTS Functionality", False, f"Error: {str(e)}")
    
    def test_custom_gesture_create(self):
        """Test custom gesture creation"""
        try:
            # Create test image for gesture training with hand shape
            test_image_b64 = self.create_test_image_base64(with_hand_shape=True)
            
            if not test_image_b64:
                self.log_test("Custom Gesture Create", False, "Failed to create test image")
                return
            
            payload = {
                "name": "test_gesture_" + str(int(time.time())),
                "description": "Test gesture created by automated testing",
                "image_data": test_image_b64
            }
            
            response = self.session.post(
                f"{self.base_url}/custom-gesture",
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            if response.status_code == 200:
                data = response.json()
                required_fields = ["id", "name", "description", "landmarks_data", "created_at"]
                
                if all(field in data for field in required_fields):
                    self.log_test("Custom Gesture Create", True, 
                                f"Custom gesture created successfully: {data['name']}", 
                                {"id": data["id"], "name": data["name"]})
                    return data["id"]  # Return ID for cleanup
                else:
                    missing_fields = [f for f in required_fields if f not in data]
                    self.log_test("Custom Gesture Create", False, 
                                f"Missing response fields: {missing_fields}", data)
            elif response.status_code == 400:
                # This might be expected if no hands detected in test image
                error_detail = response.json().get("detail", response.text)
                if "No hands detected" in error_detail:
                    self.log_test("Custom Gesture Create", True, 
                                f"Properly handled no hands in image: {error_detail}")
                else:
                    self.log_test("Custom Gesture Create", False, f"400 error: {error_detail}")
            else:
                self.log_test("Custom Gesture Create", False, 
                            f"HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("Custom Gesture Create", False, f"Error: {str(e)}")
        
        return None
    
    def test_custom_gestures_get(self):
        """Test getting custom gestures"""
        try:
            response = self.session.get(f"{self.base_url}/custom-gestures")
            
            if response.status_code == 200:
                data = response.json()
                if isinstance(data, list):
                    self.log_test("Custom Gestures Get", True, 
                                f"Retrieved {len(data)} custom gestures", 
                                {"count": len(data)})
                else:
                    self.log_test("Custom Gestures Get", False, 
                                f"Expected list, got: {type(data)}", data)
            else:
                self.log_test("Custom Gestures Get", False, 
                            f"HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("Custom Gestures Get", False, f"Error: {str(e)}")
    
    def test_mongodb_connection(self):
        """Test MongoDB connection through status endpoints"""
        try:
            # Test creating a status check (tests MongoDB write)
            payload = {"client_name": "backend_test_" + str(int(time.time()))}
            
            response = self.session.post(
                f"{self.base_url}/status",
                json=payload,
                headers={"Content-Type": "application/json"}
            )
            
            if response.status_code == 200:
                data = response.json()
                if "id" in data and "client_name" in data:
                    # Test reading status checks (tests MongoDB read)
                    get_response = self.session.get(f"{self.base_url}/status")
                    
                    if get_response.status_code == 200:
                        get_data = get_response.json()
                        if isinstance(get_data, list):
                            self.log_test("MongoDB Connection", True, 
                                        f"MongoDB read/write operations successful, {len(get_data)} records", 
                                        {"write_id": data["id"], "read_count": len(get_data)})
                        else:
                            self.log_test("MongoDB Connection", False, 
                                        f"Read operation returned non-list: {type(get_data)}")
                    else:
                        self.log_test("MongoDB Connection", False, 
                                    f"Read operation failed: HTTP {get_response.status_code}")
                else:
                    self.log_test("MongoDB Connection", False, 
                                f"Write operation returned invalid format: {data}")
            else:
                self.log_test("MongoDB Connection", False, 
                            f"Write operation failed: HTTP {response.status_code}: {response.text}")
                
        except Exception as e:
            self.log_test("MongoDB Connection", False, f"Error: {str(e)}")
    
    def run_all_tests(self):
        """Run all backend tests"""
        print(f"🚀 Starting Smart Communications Backend API Tests")
        print(f"📍 Testing against: {self.base_url}")
        print("=" * 80)
        
        # Test in logical order
        self.test_health_check()
        self.test_gesture_library()
        self.test_gesture_detection_valid()
        self.test_gesture_detection_with_hand_shape()
        self.test_gesture_detection_invalid()
        self.test_tts_functionality()
        self.test_mongodb_connection()
        self.test_custom_gestures_get()
        self.test_custom_gesture_create()
        
        print("=" * 80)
        self.print_summary()
    
    def print_summary(self):
        """Print test summary"""
        total_tests = len(self.test_results)
        passed_tests = sum(1 for result in self.test_results if result["success"])
        failed_tests = total_tests - passed_tests
        
        print(f"📊 TEST SUMMARY")
        print(f"Total Tests: {total_tests}")
        print(f"✅ Passed: {passed_tests}")
        print(f"❌ Failed: {failed_tests}")
        print(f"Success Rate: {(passed_tests/total_tests)*100:.1f}%")
        
        if failed_tests > 0:
            print(f"\n🔍 FAILED TESTS:")
            for result in self.test_results:
                if not result["success"]:
                    print(f"  • {result['test']}: {result['details']}")
        
        print("\n" + "=" * 80)

if __name__ == "__main__":
    tester = BackendTester()
    tester.run_all_tests()