"""Numerical summaries for hourly institutional traffic."""

import numpy as np
import pandas as pd


def trailing_std_24h(hourly_bytes: pd.Series) -> pd.Series:
    """Population SD of the 24 preceding hourly slots on a complete time grid."""
    values = hourly_bytes.to_numpy(dtype=np.float64, na_value=np.nan)
    # Window i ends immediately before observation i. Padding preserves gaps
    # and marks the first 24 windows as incomplete.
    padded = np.pad(values, (24, 0), constant_values=np.nan)
    windows = np.lib.stride_tricks.sliding_window_view(padded, 24)[:-1]
    return pd.Series(windows.std(axis=1, ddof=0), index=hourly_bytes.index)
