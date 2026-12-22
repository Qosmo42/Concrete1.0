import io

from django.contrib import messages
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST
from pypdf import PdfReader

from . import skills
from .forms import AnalysisForm, RegisterForm
from .models import Analysis


def register(request):
    if request.user.is_authenticated:
        return redirect("dashboard")
    form = RegisterForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        user = form.save()
        login(request, user)
        messages.success(request, "Account created. Welcome!")
        return redirect("dashboard")
    return render(request, "registration/register.html", {"form": form})


@login_required
def dashboard(request):
    analyses = Analysis.objects.filter(user=request.user)
    best = analyses.order_by("-score").first()
    return render(
        request,
        "analyser/dashboard.html",
        {"analyses": analyses, "best": best, "total": analyses.count()},
    )


def _extract_pdf_text(uploaded_file):
    reader = PdfReader(io.BytesIO(uploaded_file.read()))
    pages = [(page.extract_text() or "") for page in reader.pages]
    return "\n".join(pages).strip()


@login_required
def analyse(request):
    form = AnalysisForm(request.POST or None, request.FILES or None)
    if request.method == "POST" and form.is_valid():
        resume_text = (form.cleaned_data["resume_text"] or "").strip()
        uploaded = form.cleaned_data.get("resume_file")
        if uploaded:
            try:
                pdf_text = _extract_pdf_text(uploaded)
            except Exception:
                form.add_error(
                    "resume_file",
                    "Could not read that PDF. Try another file, or paste your resume text.",
                )
                return render(request, "analyser/analyse.html", {"form": form})
            if pdf_text:
                resume_text = pdf_text
            elif not resume_text:
                form.add_error(
                    "resume_file",
                    "No text could be extracted from that PDF (it may be a "
                    "scanned image). Please paste your resume text instead.",
                )
                return render(request, "analyser/analyse.html", {"form": form})

        job_description = form.cleaned_data["job_description"]
        result = skills.analyse(resume_text, job_description)
        analysis = Analysis.objects.create(
            user=request.user,
            job_title=form.cleaned_data["job_title"],
            resume_text=resume_text,
            job_description=job_description,
            score=result["score"],
            matched_skills=result["matched"],
            missing_skills=result["missing"],
            extra_skills=result["extra"],
            suggestions=result["suggestions"],
        )
        return redirect("analysis_detail", pk=analysis.pk)
    return render(request, "analyser/analyse.html", {"form": form})


@login_required
def analysis_detail(request, pk):
    analysis = get_object_or_404(Analysis, pk=pk, user=request.user)
    return render(request, "analyser/detail.html", {"analysis": analysis})


@login_required
@require_POST
def analysis_delete(request, pk):
    analysis = get_object_or_404(Analysis, pk=pk, user=request.user)
    analysis.delete()
    messages.success(request, "Analysis deleted.")
    return redirect("dashboard")
