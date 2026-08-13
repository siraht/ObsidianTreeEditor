#!/usr/bin/env python3
"""Project-local Agent Quality Gauntlet runtime. Managed by `qg upgrade`."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _aqg.cli import main
raise SystemExit(main())
