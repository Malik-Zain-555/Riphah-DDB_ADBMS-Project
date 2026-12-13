"""Shared, deterministic description of the Riphah dataset.

Every script (generator, load script, tests) imports this module, so the
same seed always gives the same students, courses and faculty on every clone.
"""
import random

SEED = 57113                      # fixed seed -> identical data on every clone
CAMPUSES = ["M", "L", "F"]
CAMPUS_NAME = {"M": "Main", "L": "Lahore", "F": "Faisalabad"}
N_STUDENTS = 30_000
STUDENT_SPLIT = {"M": 15_000, "L": 9_000, "F": 6_000}   # 50 / 30 / 20 %
COURSE_SPLIT = {"M": 450, "L": 270, "F": 180}            # 900 courses
N_FACULTY = 1_200
ENROLL_PER_STUDENT = 8                                   # 240,000 enrollments
CROSS_CAMPUS_RATE = 0.05                                 # 5 % electives elsewhere
SEMESTERS = ["2024-FA", "2025-SP", "2025-FA", "2026-SP"]
PROGRAMS = ["BSCS", "BSSE", "BSAI", "BSDS", "BBA", "BSEE", "PharmD", "MBBS"]
DEPTS = ["CS", "SE", "AI", "DS", "EE", "Math", "Physics", "Management",
         "Pharmacy", "Medicine"]                         # ~120 faculty per dept
FIRST = ["Ali", "Sara", "Hamza", "Ayesha", "Bilal", "Zainab", "Usman", "Fatima",
         "Ahmed", "Hira", "Umar", "Maryam", "Hassan", "Iqra", "Saad", "Amna",
         "Zain", "Noor", "Ehtisham", "Mahnoor", "Talha", "Areeba", "Fahad", "Laiba"]
LAST = ["Khan", "Ahmed", "Malik", "Hussain", "Raza", "Iqbal", "Shah", "Butt",
        "Chaudhry", "Qureshi", "Siddiqui", "Javed", "Aslam", "Rehman", "Abbasi"]

# Workload mix (Deliverable 1, section 2). Same for baseline and cluster.
MIX = [("q2_student_enrollments", 0.60),
       ("q4_faculty_directory", 0.20),
       ("q3_course_roster", 0.05),
       ("registration", 0.15)]
BENCH_SEMESTER = "BENCH"          # registrations made by the benchmark


def student_campus_map():
    """sid -> campus. sids 1..30000, campuses shuffled with the fixed seed."""
    rng = random.Random(SEED)
    labels = [c for c in CAMPUSES for _ in range(STUDENT_SPLIT[c])]
    rng.shuffle(labels)
    return {sid: labels[sid - 1] for sid in range(1, N_STUDENTS + 1)}


def sids_by_campus():
    m = student_campus_map()
    out = {c: [] for c in CAMPUSES}
    for sid, c in m.items():
        out[c].append(sid)
    return out


def courses():
    rng = random.Random(SEED + 1)
    out = []
    for c in CAMPUSES:
        for i in range(1, COURSE_SPLIT[c] + 1):
            dept = DEPTS[(i - 1) % len(DEPTS)]
            out.append({"_id": f"{c}-{i:03d}", "campus": c, "dept": dept,
                        "title": f"{dept} {100 + i}", "credits": rng.choice([2, 3, 3, 4]),
                        "seats": 300})
    return out


def cids_by_campus():
    out = {c: [] for c in CAMPUSES}
    for crs in courses():
        out[crs["campus"]].append(crs["_id"])
    return out


def campus_for_client(i):
    """Client i (0-based) acts as an office of this campus: 50/30/20 split.
    1 client -> M; 4 -> M M L F; 8 -> M M M M L L F F (approx); 16 -> 8/5/3."""
    pattern = ["M", "L", "M", "F", "M", "L", "M", "F", "M", "L"]  # 5 M, 3 L, 2 F
    return pattern[i % len(pattern)]
