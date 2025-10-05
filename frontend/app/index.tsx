import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Alert,
  Platform,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { Camera, CameraType, CameraView } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import * as Speech from 'expo-speech';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

interface HandLandmark {
  x: number;
  y: number;
  z: number;
}

interface DetectedHand {
  landmarks: HandLandmark[];
  handedness: string;
  confidence: number;
}

interface GestureResponse {
  success: boolean;
  hands: DetectedHand[];
  gesture_prediction?: string;
  confidence?: number;
  message: string;
}

const EXPO_BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export default function SmartCommunications() {
  // Camera and permissions
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [cameraType, setCameraType] = useState<CameraType>('front');
  const cameraRef = useRef<CameraView>(null);

  // Gesture detection state
  const [isDetecting, setIsDetecting] = useState(false);
  const [currentGesture, setCurrentGesture] = useState<string>('');
  const [gestureText, setGestureText] = useState<string>('');
  const [confidence, setConfidence] = useState<number>(0);
  const [detectionHistory, setDetectionHistory] = useState<string[]>([]);

  // UI state
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [status, setStatus] = useState<'idle' | 'detecting' | 'speaking'>('idle');

  // Animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // Request camera permissions
  useEffect(() => {
    (async () => {
      const { status } = await Camera.requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
    })();
  }, []);

  // Start pulse animation for detecting state
  useEffect(() => {
    if (isDetecting) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ])
      );
      pulse.start();

      return () => {
        pulse.stop();
        pulseAnim.setValue(1);
      };
    }
  }, [isDetecting]);

  // Fade in animation for gesture text
  useEffect(() => {
    if (currentGesture) {
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }).start();
    } else {
      fadeAnim.setValue(0);
    }
  }, [currentGesture]);

  // Gesture text mapping
  const getGestureText = (gesture: string): string => {
    const gestureMap: Record<string, string> = {
      'thumbs_up': 'Good job!',
      'peace_sign': 'Peace',
      'pointing': 'Look there',
      'fist': 'Stop',
      'two': 'Two',
      'three': 'Three',
      'four': 'Four',
      'five': 'Hello',
      'unknown': '...'
    };
    return gestureMap[gesture] || gesture;
  };

  // Capture and process frame
  const captureAndDetect = async () => {
    if (!cameraRef.current || isDetecting) return;

    try {
      setIsDetecting(true);
      setStatus('detecting');

      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: true,
        skipProcessing: true,
      });

      if (!photo?.base64) {
        throw new Error('Failed to capture image');
      }

      // Send to backend for processing
      const response = await fetch(`${EXPO_BACKEND_URL}/api/detect-gesture`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image_data: photo.base64,
        }),
      });

      const result: GestureResponse = await response.json();

      if (result.success && result.gesture_prediction) {
        const gesture = result.gesture_prediction;
        const conf = result.confidence || 0;
        const text = getGestureText(gesture);

        setCurrentGesture(gesture);
        setGestureText(text);
        setConfidence(conf);

        // Add to history
        setDetectionHistory(prev => [text, ...prev.slice(0, 4)]);

        // Auto-speak if enabled and confidence is high enough
        if (autoSpeak && conf > 0.7 && text !== '...') {
          speakText(text);
        }
      } else {
        setCurrentGesture('unknown');
        setGestureText('...');
        setConfidence(0);
      }
    } catch (error) {
      console.error('Detection error:', error);
      Alert.alert('Detection Error', 'Failed to detect gesture. Please try again.');
    } finally {
      setIsDetecting(false);
      setStatus('idle');
    }
  };

  // Text-to-speech
  const speakText = async (text: string) => {
    try {
      setIsSpeaking(true);
      setStatus('speaking');
      
      await Speech.speak(text, {
        language: 'en-US',
        pitch: 1.0,
        rate: 0.8,
      });
    } catch (error) {
      console.error('Speech error:', error);
    } finally {
      setIsSpeaking(false);
      setStatus('idle');
    }
  };

  // Start continuous detection
  const startDetection = () => {
    const interval = setInterval(() => {
      if (!isDetecting) {
        captureAndDetect();
      }
    }, 2000); // Detect every 2 seconds

    // Store interval ID for cleanup
    return interval;
  };

  const [detectionInterval, setDetectionInterval] = useState<NodeJS.Timeout | null>(null);

  const toggleDetection = () => {
    if (detectionInterval) {
      clearInterval(detectionInterval);
      setDetectionInterval(null);
      setStatus('idle');
    } else {
      const interval = startDetection();
      setDetectionInterval(interval);
    }
  };

  // Cleanup interval on unmount
  useEffect(() => {
    return () => {
      if (detectionInterval) {
        clearInterval(detectionInterval);
      }
    };
  }, [detectionInterval]);

  if (hasPermission === null) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.loadingText}>Requesting camera permission...</Text>
      </SafeAreaView>
    );
  }

  if (hasPermission === false) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.errorText}>No access to camera</Text>
        <TouchableOpacity
          style={styles.permissionButton}
          onPress={async () => {
            const { status } = await Camera.requestCameraPermissionsAsync();
            setHasPermission(status === 'granted');
          }}
        >
          <Text style={styles.permissionButtonText}>Grant Permission</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, isDarkMode ? styles.darkContainer : styles.lightContainer]}>
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />
      
      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.title, isDarkMode ? styles.lightText : styles.darkText]}>
          Smart Communications
        </Text>
        <View style={styles.headerControls}>
          <TouchableOpacity
            style={[styles.controlButton, isDarkMode ? styles.darkButton : styles.lightButton]}
            onPress={() => setIsDarkMode(!isDarkMode)}
          >
            <Ionicons
              name={isDarkMode ? 'sunny' : 'moon'}
              size={20}
              color={isDarkMode ? '#FFD700' : '#4A90E2'}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content */}
      <View style={styles.mainContent}>
        {/* Camera View */}
        <View style={styles.cameraContainer}>
          <Animated.View style={[styles.cameraWrapper, { transform: [{ scale: pulseAnim }] }]}>
            <CameraView
              ref={cameraRef}
              style={styles.camera}
              facing={cameraType}
            />
            
            {/* Camera Overlay */}
            <View style={styles.cameraOverlay}>
              {/* Status Indicator */}
              <BlurView intensity={80} tint={isDarkMode ? 'dark' : 'light'} style={styles.statusIndicator}>
                <View style={[styles.statusDot, getStatusColor(status)]} />
                <Text style={[styles.statusText, isDarkMode ? styles.lightText : styles.darkText]}>
                  {getStatusText(status)}
                </Text>
              </BlurView>

              {/* Hand Detection Overlay */}
              {currentGesture && (
                <Animated.View style={[styles.gestureOverlay, { opacity: fadeAnim }]}>
                  <BlurView intensity={60} tint={isDarkMode ? 'dark' : 'light'} style={styles.gestureInfo}>
                    <Text style={[styles.gestureLabel, isDarkMode ? styles.lightText : styles.darkText]}>
                      {currentGesture.replace('_', ' ').toUpperCase()}
                    </Text>
                    <View style={styles.confidenceBar}>
                      <View style={[styles.confidenceFill, { width: `${confidence * 100}%` }]} />
                    </View>
                    <Text style={[styles.confidenceText, isDarkMode ? styles.lightText : styles.darkText]}>
                      {Math.round(confidence * 100)}%
                    </Text>
                  </BlurView>
                </Animated.View>
              )}
            </View>
          </Animated.View>

          {/* Camera Controls */}
          <View style={styles.cameraControls}>
            <TouchableOpacity
              style={[styles.cameraControlButton, isDarkMode ? styles.darkButton : styles.lightButton]}
              onPress={() => setCameraType(cameraType === 'back' ? 'front' : 'back')}
            >
              <Ionicons name="camera-reverse" size={24} color={isDarkMode ? '#FFF' : '#000'} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.captureButton, detectionInterval ? styles.activeButton : {}]}
              onPress={toggleDetection}
            >
              <LinearGradient
                colors={detectionInterval ? ['#FF6B6B', '#FF8E53'] : ['#4A90E2', '#357ABD']}
                style={styles.captureGradient}
              >
                <Ionicons
                  name={detectionInterval ? 'stop' : 'scan'}
                  size={32}
                  color="#FFF"
                />
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.cameraControlButton, isDarkMode ? styles.darkButton : styles.lightButton]}
              onPress={captureAndDetect}
              disabled={isDetecting}
            >
              {isDetecting ? (
                <ActivityIndicator size={24} color={isDarkMode ? '#FFF' : '#000'} />
              ) : (
                <Ionicons name="camera" size={24} color={isDarkMode ? '#FFF' : '#000'} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Output Panel */}
        <BlurView intensity={90} tint={isDarkMode ? 'dark' : 'light'} style={styles.outputPanel}>
          <View style={styles.outputHeader}>
            <Text style={[styles.outputTitle, isDarkMode ? styles.lightText : styles.darkText]}>
              Real-time Output
            </Text>
            <TouchableOpacity
              style={[styles.autoSpeakButton, autoSpeak ? styles.activeAutoSpeak : {}]}
              onPress={() => setAutoSpeak(!autoSpeak)}
            >
              <Ionicons
                name={autoSpeak ? 'volume-high' : 'volume-mute'}
                size={20}
                color={autoSpeak ? '#4CAF50' : '#999'}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.currentOutput}>
            <Text style={[styles.gestureTextDisplay, isDarkMode ? styles.lightText : styles.darkText]}>
              {gestureText || 'Ready to detect gestures...'}
            </Text>
            {gestureText && (
              <TouchableOpacity
                style={[styles.speakButton, isSpeaking ? styles.speakingButton : {}]}
                onPress={() => speakText(gestureText)}
                disabled={isSpeaking}
              >
                <Ionicons
                  name={isSpeaking ? 'volume-high' : 'volume-medium'}
                  size={24}
                  color="#FFF"
                />
              </TouchableOpacity>
            )}
          </View>

          {/* History */}
          <View style={styles.history}>
            <Text style={[styles.historyTitle, isDarkMode ? styles.lightText : styles.darkText]}>
              Recent
            </Text>
            {detectionHistory.map((item, index) => (
              <Text
                key={index}
                style={[
                  styles.historyItem,
                  isDarkMode ? styles.lightText : styles.darkText,
                  { opacity: 1 - (index * 0.2) }
                ]}
              >
                {item}
              </Text>
            ))}
          </View>
        </BlurView>
      </View>
    </SafeAreaView>
  );
}

function getStatusColor(status: string) {
  switch (status) {
    case 'detecting': return { backgroundColor: '#FF9500' };
    case 'speaking': return { backgroundColor: '#4CAF50' };
    default: return { backgroundColor: '#999' };
  }
}

function getStatusText(status: string) {
  switch (status) {
    case 'detecting': return 'Detecting...';
    case 'speaking': return 'Speaking';
    default: return 'Ready';
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  darkContainer: {
    backgroundColor: '#0A0A0B',
  },
  lightContainer: {
    backgroundColor: '#F5F5F7',
  },
  loadingText: {
    fontSize: 16,
    textAlign: 'center',
    marginTop: 50,
    color: '#666',
  },
  errorText: {
    fontSize: 18,
    textAlign: 'center',
    marginTop: 50,
    color: '#FF6B6B',
  },
  permissionButton: {
    backgroundColor: '#4A90E2',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 20,
    alignSelf: 'center',
  },
  permissionButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  lightText: {
    color: '#FFFFFF',
  },
  darkText: {
    color: '#000000',
  },
  headerControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  controlButton: {
    padding: 8,
    borderRadius: 20,
    marginLeft: 8,
  },
  darkButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  lightButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  mainContent: {
    flex: 1,
    padding: 16,
  },
  cameraContainer: {
    flex: 1,
    marginBottom: 16,
  },
  cameraWrapper: {
    flex: 1,
    borderRadius: 20,
    overflow: 'hidden',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
  statusIndicator: {
    position: 'absolute',
    top: 16,
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusText: {
    fontSize: 14,
    fontWeight: '600',
  },
  gestureOverlay: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    right: 16,
  },
  gestureInfo: {
    padding: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  gestureLabel: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  confidenceBar: {
    width: '100%',
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 2,
    marginBottom: 8,
  },
  confidenceFill: {
    height: '100%',
    backgroundColor: '#4CAF50',
    borderRadius: 2,
  },
  confidenceText: {
    fontSize: 14,
    fontWeight: '600',
  },
  cameraControls: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
  },
  cameraControlButton: {
    padding: 12,
    borderRadius: 25,
    marginHorizontal: 8,
  },
  captureButton: {
    marginHorizontal: 20,
  },
  activeButton: {
    transform: [{ scale: 1.1 }],
  },
  captureGradient: {
    width: 70,
    height: 70,
    borderRadius: 35,
    justifyContent: 'center',
    alignItems: 'center',
  },
  outputPanel: {
    borderRadius: 20,
    padding: 20,
    minHeight: 200,
  },
  outputHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  outputTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  autoSpeakButton: {
    padding: 8,
    borderRadius: 20,
  },
  activeAutoSpeak: {
    backgroundColor: 'rgba(76, 175, 80, 0.2)',
  },
  currentOutput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  gestureTextDisplay: {
    fontSize: 20,
    fontWeight: '600',
    flex: 1,
  },
  speakButton: {
    backgroundColor: '#4A90E2',
    padding: 12,
    borderRadius: 25,
    marginLeft: 12,
  },
  speakingButton: {
    backgroundColor: '#4CAF50',
  },
  history: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.2)',
    paddingTop: 16,
  },
  historyTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
    opacity: 0.7,
  },
  historyItem: {
    fontSize: 14,
    marginBottom: 4,
  },
});