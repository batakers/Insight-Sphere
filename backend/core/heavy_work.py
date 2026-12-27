"""Hitungan yang memuat seluruh barang atau laporan ke memori berjalan satu per satu (SPEC 4.12).

Pada batasnya (10.000 barang di 10 cabang) satu tabel stok butuh sekitar 200 MB, dan server demo hanya
punya 512 MB. Yang menunggu giliran belum memegang koneksi database dan tidak memakai thread.
"""
from fastapi import Depends


async def _one_at_a_time():
    yield


# Satu objek untuk semua endpoint, dan dipasang lewat `dependencies=[...]` supaya didapat sebelum koneksi database.
HEAVY_WORK = Depends(_one_at_a_time, scope="function", max_concurrency=1)
