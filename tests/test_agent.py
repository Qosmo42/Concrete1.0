from unittest.mock import Mock

import pytest
from google.genai import types
from pypdf import PdfReader

from vpa.agent import VoiceAgent, MAX_TOOL_ROUNDS
from vpa.config import GEMINI_MODEL
from vpa.pdf_utils import validate_pdf
from vpa.sample_faq import FACTS, SAMPLE_PDF_PATH
from vpa.tools import SearchResult, Source


def response(*parts):
    return types.GenerateContentResponse(candidates=[
        types.Candidate(content=types.Content(role="model", parts=list(parts)))
    ])


def answer(text):
    return response(types.Part.from_text(text=text))


def call(name, **args):
    return response(types.Part.from_function_call(name=name, args=args))


@pytest.fixture
def document():
    return validate_pdf(SAMPLE_PDF_PATH.read_bytes(), SAMPLE_PDF_PATH.name)


def test_sample_pdf_contains_every_fact(document):
    pdf = PdfReader(SAMPLE_PDF_PATH)
    text = " ".join(" ".join(page.extract_text().split()) for page in pdf.pages)
    assert document.page_count == 3
    assert len(FACTS) == 15
    assert all(fact in text for fact in FACTS.values())


def test_grounded_input_and_model(document):
    client = Mock()
    client.models.generate_content.return_value = answer("The minimum score is 700.")
    agent = VoiceAgent(document, client=client)
    result = agent.reply("Minimum credit score?")
    request = client.models.generate_content.call_args.kwargs
    assert request["model"] == GEMINI_MODEL
    assert request["contents"][0].parts[0].inline_data.data == document.data
    assert request["contents"][0].parts[0].inline_data.mime_type == "application/pdf"
    assert result.spoken_text == "The minimum score is 700."
    assert result.tools_called == []
    assert not result.escalated


def test_history_and_reset(document):
    client = Mock()
    client.models.generate_content.side_effect = [answer("The minimum is 5 years."), answer("The maximum is 30 years.")]
    agent = VoiceAgent(document, client=client)
    agent.reply("What is the minimum tenure?")
    agent.reply("And the maximum?")
    contents = client.models.generate_content.call_args.kwargs["contents"]
    assert [c.role for c in contents] == ["user", "model", "user"]
    assert contents[0].parts[1].text == "What is the minimum tenure?"
    assert contents[1].parts[0].text == "The minimum is 5 years."
    assert contents[2].parts[0].text == "And the maximum?"
    assert len(agent.history) == 2
    agent.reset()
    assert agent.history == []
    assert not agent.escalated


def test_tool_gating(document):
    client = Mock()
    client.models.generate_content.return_value = answer("I do not know.")
    provider = Mock()
    agent = VoiceAgent(document, client=client, search_provider=provider)
    for enabled, expected in [
        (False, {"escalate_to_human"}),
        (True, {"escalate_to_human", "web_search"}),
    ]:
        agent.reply("What is the latest news?", search_enabled=enabled)
        declarations = client.models.generate_content.call_args.kwargs["config"].tools[0].function_declarations
        assert {d.name for d in declarations} == expected
    provider.assert_not_called()


def test_no_unconfigured_search(document):
    client = Mock()
    agent = VoiceAgent(document, client=client)
    assert not agent.search_available
    with pytest.raises(ValueError, match="not configured"):
        agent.reply("Search the web", search_enabled=True)
    client.models.generate_content.assert_not_called()


def test_reject_model_attempt_to_call_disabled_search(document):
    client = Mock()
    provider = Mock()
    client.models.generate_content.side_effect = [
        call("web_search", query="latest news"), answer("I cannot search."),
    ]
    result = VoiceAgent(document, client=client, search_provider=provider).reply("Search the web")
    assert result.tools_called == []
    provider.assert_not_called()
    returned = client.models.generate_content.call_args.kwargs["contents"][-1].parts[0].function_response
    assert "error" in returned.response


def test_escalation_and_function_response(document):
    client = Mock()
    first = call("escalate_to_human", reason="Customer requested a human")
    first.candidates[0].content.parts[0].thought_signature = b"test-signature"
    client.models.generate_content.side_effect = [
        first, answer("I have recorded your escalation in this demo."),
        answer("The loan tenure is 5 to 30 years."),
    ]
    agent = VoiceAgent(document, client=client)
    result = agent.reply("I want a human.")
    assert result.escalated
    assert result.tools_called == ["escalate_to_human"]
    contents = client.models.generate_content.call_args.kwargs["contents"]
    assert contents[-2].parts[0].thought_signature == b"test-signature"
    assert contents[-1].parts[0].function_response.response["status"] == "escalated"
    assert agent.reply("What is the loan tenure?").escalated
    agent.reset()
    assert not agent.escalated


def test_search_sources_and_disable_after_search(document):
    client = Mock()
    provider = Mock(return_value=SearchResult("A current fact.", [
        Source("Example", "https://example.org"),
        Source("Duplicate", "https://example.org"),
        Source("Unsafe", "javascript:alert(1)"),
    ]))
    client.models.generate_content.side_effect = [
        call("web_search", query="current public fact"),
        answer("A current fact."),
        answer("I cannot answer from the PDF."),
    ]
    agent = VoiceAgent(document, client=client, search_provider=provider)
    result = agent.reply("What is current?", search_enabled=True)
    assert result.tools_called == ["web_search"]
    assert result.sources == [Source("Example", "https://example.org")]
    provider.assert_called_once_with("current public fact")
    agent.reply("Repeat that.", search_enabled=False)
    assert "omitted" in client.models.generate_content.call_args.kwargs["contents"][1].parts[0].text


def test_search_failure_does_not_invent_sources(document):
    client = Mock()
    provider = Mock(side_effect=RuntimeError("provider failed"))
    client.models.generate_content.side_effect = [
        call("web_search", query="current public fact"), answer("Search is unavailable."),
    ]
    result = VoiceAgent(document, client=client, search_provider=provider).reply("Search", search_enabled=True)
    assert result.sources == []
    assert result.tools_called == ["web_search"]
    returned = client.models.generate_content.call_args.kwargs["contents"][-1].parts[0].function_response
    assert "error" in returned.response


def test_max_tool_rounds(document):
    client = Mock()
    client.models.generate_content.return_value = call("unknown_tool")
    agent = VoiceAgent(document, client=client)
    with pytest.raises(ValueError, match="tool-call limit"):
        agent.reply("Help")
    assert client.models.generate_content.call_count == MAX_TOOL_ROUNDS + 1
    assert agent.history == []


def test_hinglish_response_language(document):
    client = Mock()
    client.models.generate_content.return_value = answer("Minimum salary 25,000 hai.")
    result = VoiceAgent(document, client=client).reply("Minimum salary kitni hai?")
    assert result.language == "Hinglish"
    assert "Reply in Hinglish" in client.models.generate_content.call_args.kwargs["config"].system_instruction


def test_hindi_prompt_requires_devanagari(document):
    client = Mock()
    client.models.generate_content.return_value = answer("ऋण की अवधि पाँच से तीस वर्ष है।")
    result = VoiceAgent(document, client=client).reply("ऋण की अवधि कितनी है?")
    assert result.language == "Hindi"
    instruction = client.models.generate_content.call_args.kwargs["config"].system_instruction
    assert "Devanagari" in instruction
    assert "Do not transliterate" in instruction


def test_empty_input_and_empty_gemini_response(document):
    client = Mock()
    client.models.generate_content.return_value = answer("")
    agent = VoiceAgent(document, client=client)
    with pytest.raises(ValueError, match="enter a question"):
        agent.reply("   ")
    client.models.generate_content.assert_not_called()
    with pytest.raises(ValueError, match="no answer"):
        agent.reply("Hello")
    assert not agent.history
