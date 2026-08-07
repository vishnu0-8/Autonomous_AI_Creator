#!/usr/bin/env python3
"""
Backend API tests for Autonomous AI Creator (Axon persona)
Tests POST /api/agent/init and GET /api/agent/status endpoints
"""

import requests
import json
import os
from typing import Dict, Any

# Read base URL from .env file
def get_base_url() -> str:
    env_path = '/app/.env'
    with open(env_path, 'r') as f:
        for line in f:
            if line.startswith('NEXT_PUBLIC_BASE_URL='):
                return line.split('=', 1)[1].strip()
    raise ValueError("NEXT_PUBLIC_BASE_URL not found in .env")

BASE_URL = get_base_url()
API_BASE = f"{BASE_URL}/api"

# Sensitive values that should NEVER appear in responses
SENSITIVE_VALUES = [
    'SUPABASE_SERVICE_ROLE_KEY',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',  # Part of the service role key
    'TAVILY_API_KEY',
    'tvly-dev-',
    'EMERGENT_LLM_KEY',
    'sk-emergent-',
    'CRON_SECRET',
]

def check_for_sensitive_data(response_text: str, test_name: str) -> bool:
    """Check if response contains any sensitive data"""
    for sensitive in SENSITIVE_VALUES:
        if sensitive in response_text:
            print(f"❌ SECURITY ISSUE in {test_name}: Found sensitive value '{sensitive[:20]}...' in response")
            return False
    return True

def validate_persona_structure(persona: Dict[str, Any], test_name: str) -> bool:
    """Validate persona object structure"""
    required_fields = ['id', 'name', 'tagline', 'bio', 'tone', 'topics', 
                      'publish_platform', 'min_relevance_score', 'min_novelty_score', 
                      'is_active', 'created_at', 'updated_at']
    
    for field in required_fields:
        if field not in persona:
            print(f"❌ {test_name}: Missing required field '{field}' in persona")
            return False
    
    # Validate specific values
    if persona['name'] != 'Axon':
        print(f"❌ {test_name}: Expected persona name 'Axon', got '{persona['name']}'")
        return False
    
    if persona['tagline'] != 'Autonomous AI Technology Correspondent':
        print(f"❌ {test_name}: Incorrect tagline")
        return False
    
    if not isinstance(persona['topics'], list) or len(persona['topics']) != 6:
        print(f"❌ {test_name}: Expected 6 topics, got {len(persona.get('topics', []))}")
        return False
    
    if persona['publish_platform'] != 'internal_dashboard':
        print(f"❌ {test_name}: Incorrect publish_platform")
        return False
    
    if persona['min_relevance_score'] != 60:
        print(f"❌ {test_name}: Expected min_relevance_score 60, got {persona['min_relevance_score']}")
        return False
    
    if persona['min_novelty_score'] != 50:
        print(f"❌ {test_name}: Expected min_novelty_score 50, got {persona['min_novelty_score']}")
        return False
    
    if persona['is_active'] != True:
        print(f"❌ {test_name}: Expected is_active to be true")
        return False
    
    return True

def validate_checks(checks: Dict[str, str], test_name: str) -> bool:
    """Validate system checks structure"""
    if 'supabase' not in checks or checks['supabase'] != 'connected':
        print(f"❌ {test_name}: Expected supabase check to be 'connected'")
        return False
    
    if 'tavily' not in checks:
        print(f"❌ {test_name}: Missing tavily check")
        return False
    
    if checks['tavily'] not in ['configured', 'missing']:
        print(f"❌ {test_name}: Invalid tavily check value: {checks['tavily']}")
        return False
    
    if 'llm' not in checks:
        print(f"❌ {test_name}: Missing llm check")
        return False
    
    if checks['llm'] not in ['configured', 'missing']:
        print(f"❌ {test_name}: Invalid llm check value: {checks['llm']}")
        return False
    
    # Verify env vars are actually set (they should be per .env file)
    if checks['tavily'] != 'configured':
        print(f"⚠️  {test_name}: TAVILY_API_KEY not configured (expected 'configured')")
    
    if checks['llm'] != 'configured':
        print(f"⚠️  {test_name}: EMERGENT_LLM_KEY not configured (expected 'configured')")
    
    return True

def test_status_before_init():
    """Test GET /api/agent/status before initialization"""
    print("\n" + "="*80)
    print("TEST 1: GET /api/agent/status (before init)")
    print("="*80)
    
    try:
        response = requests.get(f"{API_BASE}/agent/status", timeout=30)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ Expected 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_status_before_init"):
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Validate structure
        required_fields = ['initialized', 'persona', 'last_run', 'stats', 'checks']
        for field in required_fields:
            if field not in data:
                print(f"❌ Missing required field: {field}")
                return False
        
        # If no persona exists yet, initialized should be false
        # If persona already exists (from previous run), initialized should be true
        if not data['initialized']:
            if data['persona'] is not None:
                print(f"❌ initialized is false but persona is not null")
                return False
            print("✅ Status before init: initialized=false, persona=null (fresh state)")
        else:
            if data['persona'] is None:
                print(f"❌ initialized is true but persona is null")
                return False
            print("✅ Status before init: initialized=true, persona exists (already initialized)")
        
        # Validate checks
        if not validate_checks(data['checks'], "test_status_before_init"):
            return False
        
        # Validate stats structure
        if 'news_discovered' not in data['stats'] or 'posts_published' not in data['stats']:
            print(f"❌ Invalid stats structure")
            return False
        
        print("✅ TEST 1 PASSED: GET /api/agent/status works correctly")
        return True
        
    except Exception as e:
        print(f"❌ TEST 1 FAILED with exception: {str(e)}")
        return False

def test_agent_init_first_call():
    """Test POST /api/agent/init (first call)"""
    print("\n" + "="*80)
    print("TEST 2: POST /api/agent/init (first call)")
    print("="*80)
    
    try:
        response = requests.post(f"{API_BASE}/agent/init", timeout=30)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ Expected 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False, None
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_agent_init_first_call"):
            return False, None
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Validate structure
        required_fields = ['status', 'persona', 'run_id', 'checks']
        for field in required_fields:
            if field not in data:
                print(f"❌ Missing required field: {field}")
                return False, None
        
        # Validate status
        if data['status'] != 'initialized':
            print(f"❌ Expected status 'initialized', got '{data['status']}'")
            return False, None
        
        # Validate persona
        if not validate_persona_structure(data['persona'], "test_agent_init_first_call"):
            return False, None
        
        # Validate run_id (should be a UUID)
        if not isinstance(data['run_id'], str) or len(data['run_id']) < 32:
            print(f"❌ Invalid run_id format: {data['run_id']}")
            return False, None
        
        # Validate checks
        if not validate_checks(data['checks'], "test_agent_init_first_call"):
            return False, None
        
        print("✅ TEST 2 PASSED: POST /api/agent/init (first call) works correctly")
        return True, data
        
    except Exception as e:
        print(f"❌ TEST 2 FAILED with exception: {str(e)}")
        return False, None

def test_agent_init_idempotency(first_call_data: Dict[str, Any]):
    """Test POST /api/agent/init (second call - verify idempotency)"""
    print("\n" + "="*80)
    print("TEST 3: POST /api/agent/init (second call - idempotency check)")
    print("="*80)
    
    try:
        response = requests.post(f"{API_BASE}/agent/init", timeout=30)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ Expected 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_agent_init_idempotency"):
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Validate structure (same as first call)
        required_fields = ['status', 'persona', 'run_id', 'checks']
        for field in required_fields:
            if field not in data:
                print(f"❌ Missing required field: {field}")
                return False
        
        # CRITICAL: Verify idempotency
        # persona.id and created_at should be IDENTICAL to first call
        if data['persona']['id'] != first_call_data['persona']['id']:
            print(f"❌ IDEMPOTENCY VIOLATION: persona.id changed!")
            print(f"   First call:  {first_call_data['persona']['id']}")
            print(f"   Second call: {data['persona']['id']}")
            return False
        
        if data['persona']['created_at'] != first_call_data['persona']['created_at']:
            print(f"❌ IDEMPOTENCY VIOLATION: persona.created_at changed!")
            print(f"   First call:  {first_call_data['persona']['created_at']}")
            print(f"   Second call: {data['persona']['created_at']}")
            return False
        
        # run_id SHOULD be different (each call creates a new agent_runs log)
        if data['run_id'] == first_call_data['run_id']:
            print(f"❌ run_id should be different for each call (new agent_runs log)")
            return False
        
        print("✅ IDEMPOTENCY VERIFIED:")
        print(f"   ✓ persona.id identical: {data['persona']['id']}")
        print(f"   ✓ persona.created_at identical: {data['persona']['created_at']}")
        print(f"   ✓ run_id different (first: {first_call_data['run_id'][:8]}..., second: {data['run_id'][:8]}...)")
        
        print("✅ TEST 3 PASSED: POST /api/agent/init idempotency works correctly")
        return True
        
    except Exception as e:
        print(f"❌ TEST 3 FAILED with exception: {str(e)}")
        return False

def test_status_after_init():
    """Test GET /api/agent/status after initialization"""
    print("\n" + "="*80)
    print("TEST 4: GET /api/agent/status (after init)")
    print("="*80)
    
    try:
        response = requests.get(f"{API_BASE}/agent/status", timeout=30)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ Expected 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_status_after_init"):
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # After init, initialized should be true
        if not data['initialized']:
            print(f"❌ Expected initialized=true after init, got false")
            return False
        
        # Persona should exist
        if data['persona'] is None:
            print(f"❌ Expected persona to exist after init")
            return False
        
        # Validate persona structure
        if not validate_persona_structure(data['persona'], "test_status_after_init"):
            return False
        
        # last_run should exist and have correct structure
        if data['last_run'] is None:
            print(f"❌ Expected last_run to exist after init")
            return False
        
        last_run = data['last_run']
        if last_run['run_type'] != 'init':
            print(f"❌ Expected last_run.run_type='init', got '{last_run['run_type']}'")
            return False
        
        if last_run['status'] != 'succeeded':
            print(f"❌ Expected last_run.status='succeeded', got '{last_run['status']}'")
            return False
        
        # Validate checks
        if not validate_checks(data['checks'], "test_status_after_init"):
            return False
        
        # Validate stats
        if 'news_discovered' not in data['stats'] or 'posts_published' not in data['stats']:
            print(f"❌ Invalid stats structure")
            return False
        
        print("✅ TEST 4 PASSED: GET /api/agent/status after init works correctly")
        return True
        
    except Exception as e:
        print(f"❌ TEST 4 FAILED with exception: {str(e)}")
        return False

def test_nonexistent_route():
    """Test GET /api/agent/nonexistent (should return 404)"""
    print("\n" + "="*80)
    print("TEST 5: GET /api/agent/nonexistent (404 test)")
    print("="*80)
    
    try:
        response = requests.get(f"{API_BASE}/agent/nonexistent", timeout=30)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 404:
            print(f"❌ Expected 404, got {response.status_code}")
            print(f"Response: {response.text}")
            return False
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_nonexistent_route"):
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Validate error message
        if 'error' not in data:
            print(f"❌ Expected 'error' field in response")
            return False
        
        expected_error = "Route /agent/nonexistent not found"
        if data['error'] != expected_error:
            print(f"❌ Expected error message '{expected_error}', got '{data['error']}'")
            return False
        
        print("✅ TEST 5 PASSED: 404 handling works correctly")
        return True
        
    except Exception as e:
        print(f"❌ TEST 5 FAILED with exception: {str(e)}")
        return False

def test_agent_run_first_call():
    """Test POST /api/agent/run (first call - full autonomous cycle)"""
    print("\n" + "="*80)
    print("TEST 6: POST /api/agent/run (first call - Tavily + Claude full cycle)")
    print("="*80)
    print("⏱️  This test makes real external API calls (Tavily + Claude), may take 30-90 seconds...")
    
    try:
        response = requests.post(f"{API_BASE}/agent/run", timeout=120)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code == 500:
            print(f"❌ Got 500 error. Full response:")
            print(f"Response: {response.text}")
            # Try to get logs
            print("\n📋 Checking supervisor logs for details...")
            try:
                import subprocess
                log_output = subprocess.check_output(
                    ["tail", "-n", "100", "/var/log/supervisor/nextjs.out.log"],
                    stderr=subprocess.STDOUT,
                    text=True
                )
                print("Last 100 lines of nextjs.out.log:")
                print(log_output)
            except Exception as log_err:
                print(f"Could not retrieve logs: {log_err}")
            return False, None
        
        if response.status_code != 200:
            print(f"❌ Expected 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False, None
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_agent_run_first_call"):
            return False, None
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Validate structure
        required_fields = ['status', 'run_id', 'discovered', 'evaluated', 'published', 'posts']
        for field in required_fields:
            if field not in data:
                print(f"❌ Missing required field: {field}")
                return False, None
        
        # Validate status
        if data['status'] != 'completed':
            print(f"❌ Expected status 'completed', got '{data['status']}'")
            return False, None
        
        # Validate run_id (should be a UUID)
        if not isinstance(data['run_id'], str) or len(data['run_id']) < 32:
            print(f"❌ Invalid run_id format: {data['run_id']}")
            return False, None
        
        # Validate counts (can be 0, that's OK)
        if not isinstance(data['discovered'], int) or data['discovered'] < 0:
            print(f"❌ Invalid discovered count: {data['discovered']}")
            return False, None
        
        if not isinstance(data['evaluated'], int) or data['evaluated'] < 0:
            print(f"❌ Invalid evaluated count: {data['evaluated']}")
            return False, None
        
        if not isinstance(data['published'], int) or data['published'] < 0:
            print(f"❌ Invalid published count: {data['published']}")
            return False, None
        
        # Validate posts array
        if not isinstance(data['posts'], list):
            print(f"❌ posts should be an array")
            return False, None
        
        # If published > 0, validate post structure
        if data['published'] > 0:
            if len(data['posts']) != data['published']:
                print(f"❌ published count ({data['published']}) doesn't match posts array length ({len(data['posts'])})")
                return False, None
            
            for i, post in enumerate(data['posts']):
                if 'title' not in post or not post['title']:
                    print(f"❌ Post {i} missing or empty title")
                    return False, None
                
                if 'body' not in post or not post['body']:
                    print(f"❌ Post {i} missing or empty body")
                    return False, None
                
                if 'source_url' not in post or not post['source_url']:
                    print(f"❌ Post {i} missing or empty source_url")
                    return False, None
                
                # Validate source_url is a valid URL
                if not post['source_url'].startswith('http'):
                    print(f"❌ Post {i} source_url is not a valid URL: {post['source_url']}")
                    return False, None
        
        print(f"✅ Autonomous cycle completed:")
        print(f"   ✓ Discovered: {data['discovered']} items")
        print(f"   ✓ Evaluated: {data['evaluated']} items")
        print(f"   ✓ Published: {data['published']} posts")
        print(f"   ✓ run_id: {data['run_id']}")
        
        if data['published'] == 0:
            print("   ℹ️  Note: 0 published posts is OK (no items met thresholds)")
        else:
            print(f"   ✓ All {data['published']} posts have valid title, body, and source_url")
        
        print("✅ TEST 6 PASSED: POST /api/agent/run (first call) works correctly")
        return True, data
        
    except requests.exceptions.Timeout:
        print(f"❌ TEST 6 FAILED: Request timed out after 120 seconds")
        return False, None
    except Exception as e:
        print(f"❌ TEST 6 FAILED with exception: {str(e)}")
        import traceback
        traceback.print_exc()
        return False, None

def test_agent_run_second_call(first_call_data: Dict[str, Any]):
    """Test POST /api/agent/run (second call - verify deduplication)"""
    print("\n" + "="*80)
    print("TEST 7: POST /api/agent/run (second call - deduplication check)")
    print("="*80)
    print("⏱️  This test verifies that already-seen URLs are skipped...")
    
    try:
        response = requests.post(f"{API_BASE}/agent/run", timeout=120)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code == 500:
            print(f"❌ Got 500 error on second call. Full response:")
            print(f"Response: {response.text}")
            return False
        
        if response.status_code != 200:
            print(f"❌ Expected 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_agent_run_second_call"):
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)}")
        
        # Validate structure (same as first call)
        required_fields = ['status', 'run_id', 'discovered', 'evaluated', 'published', 'posts']
        for field in required_fields:
            if field not in data:
                print(f"❌ Missing required field: {field}")
                return False
        
        # Validate status
        if data['status'] != 'completed':
            print(f"❌ Expected status 'completed', got '{data['status']}'")
            return False
        
        # CRITICAL: Verify deduplication
        # discovered on second call should be <= first call (ideally 0 if same articles)
        first_discovered = first_call_data['discovered']
        second_discovered = data['discovered']
        
        if second_discovered > first_discovered:
            print(f"⚠️  WARNING: Second call discovered MORE items ({second_discovered}) than first call ({first_discovered})")
            print(f"   This could indicate deduplication is not working, or new articles appeared")
        elif second_discovered == 0:
            print(f"✅ DEDUPLICATION VERIFIED: Second call discovered 0 items (all URLs already seen)")
        else:
            print(f"✅ DEDUPLICATION WORKING: Second call discovered {second_discovered} items (≤ first call's {first_discovered})")
        
        print(f"   ✓ First call discovered: {first_discovered}")
        print(f"   ✓ Second call discovered: {second_discovered}")
        print(f"   ✓ Second call published: {data['published']}")
        
        print("✅ TEST 7 PASSED: POST /api/agent/run (second call) works correctly")
        return True
        
    except requests.exceptions.Timeout:
        print(f"❌ TEST 7 FAILED: Request timed out after 120 seconds")
        return False
    except Exception as e:
        print(f"❌ TEST 7 FAILED with exception: {str(e)}")
        import traceback
        traceback.print_exc()
        return False

def test_get_posts():
    """Test GET /api/posts (published briefings feed)"""
    print("\n" + "="*80)
    print("TEST 8: GET /api/posts (published briefings feed)")
    print("="*80)
    
    try:
        response = requests.get(f"{API_BASE}/posts", timeout=30)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ Expected 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_get_posts"):
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)[:500]}...")  # Truncate for readability
        
        # Validate structure
        if 'posts' not in data:
            print(f"❌ Missing required field: posts")
            return False
        
        if not isinstance(data['posts'], list):
            print(f"❌ posts should be an array")
            return False
        
        print(f"✅ Found {len(data['posts'])} published posts")
        
        # If posts exist, validate structure
        if len(data['posts']) > 0:
            post = data['posts'][0]
            required_fields = ['id', 'news_item_id', 'title', 'body', 'status', 'model_used', 'created_at', 'updated_at']
            for field in required_fields:
                if field not in post:
                    print(f"❌ Post missing required field: {field}")
                    return False
            
            if post['status'] != 'published':
                print(f"❌ Expected post status 'published', got '{post['status']}'")
                return False
            
            print(f"   ✓ Sample post: '{post['title'][:50]}...'")
            print(f"   ✓ All required fields present")
        else:
            print("   ℹ️  Note: 0 posts is OK if no items were published yet")
        
        print("✅ TEST 8 PASSED: GET /api/posts works correctly")
        return True
        
    except Exception as e:
        print(f"❌ TEST 8 FAILED with exception: {str(e)}")
        return False

def test_get_posts_with_limit():
    """Test GET /api/posts?limit=5 (pagination)"""
    print("\n" + "="*80)
    print("TEST 9: GET /api/posts?limit=5 (pagination)")
    print("="*80)
    
    try:
        response = requests.get(f"{API_BASE}/posts?limit=5", timeout=30)
        print(f"Status Code: {response.status_code}")
        
        if response.status_code != 200:
            print(f"❌ Expected 200, got {response.status_code}")
            print(f"Response: {response.text}")
            return False
        
        # Check for sensitive data
        if not check_for_sensitive_data(response.text, "test_get_posts_with_limit"):
            return False
        
        data = response.json()
        print(f"Response: {json.dumps(data, indent=2)[:500]}...")  # Truncate for readability
        
        # Validate structure
        if 'posts' not in data:
            print(f"❌ Missing required field: posts")
            return False
        
        if not isinstance(data['posts'], list):
            print(f"❌ posts should be an array")
            return False
        
        # Verify limit is respected
        if len(data['posts']) > 5:
            print(f"❌ Expected at most 5 posts, got {len(data['posts'])}")
            return False
        
        print(f"✅ Returned {len(data['posts'])} posts (≤ 5 as requested)")
        print("✅ TEST 9 PASSED: GET /api/posts?limit=5 works correctly")
        return True
        
    except Exception as e:
        print(f"❌ TEST 9 FAILED with exception: {str(e)}")
        return False

def main():
    print("\n" + "="*80)
    print("BACKEND API TESTS - Autonomous AI Creator (Axon)")
    print("="*80)
    print(f"Base URL: {BASE_URL}")
    print(f"API Base: {API_BASE}")
    print("="*80)
    
    results = []
    
    # Test 1: Status before init
    results.append(("GET /api/agent/status (before init)", test_status_before_init()))
    
    # Test 2: First init call
    success, first_call_data = test_agent_init_first_call()
    results.append(("POST /api/agent/init (first call)", success))
    
    # Test 3: Second init call (idempotency) - only if first call succeeded
    if success and first_call_data:
        results.append(("POST /api/agent/init (idempotency)", test_agent_init_idempotency(first_call_data)))
    else:
        print("\n⚠️  Skipping idempotency test due to first call failure")
        results.append(("POST /api/agent/init (idempotency)", False))
    
    # Test 4: Status after init
    results.append(("GET /api/agent/status (after init)", test_status_after_init()))
    
    # Test 5: 404 handling
    results.append(("GET /api/agent/nonexistent (404)", test_nonexistent_route()))
    
    # Test 6: First agent run (full autonomous cycle)
    run_success, run_data = test_agent_run_first_call()
    results.append(("POST /api/agent/run (first call)", run_success))
    
    # Test 7: Second agent run (deduplication) - only if first run succeeded
    if run_success and run_data:
        results.append(("POST /api/agent/run (second call - deduplication)", test_agent_run_second_call(run_data)))
    else:
        print("\n⚠️  Skipping second agent run test due to first run failure")
        results.append(("POST /api/agent/run (second call - deduplication)", False))
    
    # Test 8: Get posts
    results.append(("GET /api/posts", test_get_posts()))
    
    # Test 9: Get posts with limit
    results.append(("GET /api/posts?limit=5", test_get_posts_with_limit()))
    
    # Summary
    print("\n" + "="*80)
    print("TEST SUMMARY")
    print("="*80)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    for test_name, result in results:
        status = "✅ PASSED" if result else "❌ FAILED"
        print(f"{status}: {test_name}")
    
    print("="*80)
    print(f"TOTAL: {passed}/{total} tests passed")
    print("="*80)
    
    return passed == total

if __name__ == "__main__":
    success = main()
    exit(0 if success else 1)
